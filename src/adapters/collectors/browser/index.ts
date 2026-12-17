import type { CollectorPort, RawItem } from "../../../core/ports.js";
import { parseRobots, isAllowed } from "../../http/robots.js";
import { assertPublicHttpUrl, isPrivateOrReservedHost } from "../../http/public-host.js";
import { DEFAULT_USER_AGENT } from "../../config/sources.js";

/**
 * Coletor via browser automatizado (Playwright), para páginas públicas que
 * só renderizam conteúdo com JavaScript. Ver README.md deste módulo e
 * docs/adr/0004-coleta-via-browser.md para os limites.
 *
 * Salvaguardas (inegociáveis):
 * - só páginas públicas, sem login; host privado/local recusado antes de
 *   abrir o browser, com a mesma validação do adaptador HTTP
 *   (src/adapters/http/public-host.ts);
 * - redirecionamentos e sub-requisições da página interceptados via CDP
 *   (Fetch.requestPaused — `page.route` não intercepta o salto de um
 *   redirect, verificado em teste): requisição a host privado/local é
 *   abortada antes de sair, para uma página pública não embutir chamadas
 *   a serviços locais (SSRF); service workers bloqueados no contexto;
 * - sem bypass de CAPTCHA, paywall ou bloqueio anti-bot: se a página
 *   bloquear automação, o coletor registra a falha e para;
 * - robots.txt verificado antes de navegar;
 * - User-Agent identificável vindo do contexto/composição (ctx.userAgent,
 *   o mesmo da porta HTTP) — este módulo nunca lê process.env;
 * - screenshot/trace apenas como evidência opcional, desligados por padrão.
 *
 * Opções (target.options):
 * - waitForSelector: seletor CSS a aguardar após o carregamento.
 * - delayMs: espera adicional antes de extrair (padrão 0; use com rate limiting).
 * - screenshotPath: caminho para salvar screenshot de evidência (opcional).
 * - maxLinks: máximo de links incluídos nos metadados (padrão 100).
 * - headless: padrão true.
 * - allowPrivateHosts: INSEGURO, só para testes com fixture local. Permite
 *   navegar ao host privado do alvo (e sub-recursos do mesmo host:porta);
 *   sub-requisições a outros hosts privados continuam abortadas. Fora de
 *   produção: nunca ligar em configuração de fontes reais.
 *
 * Limite restante: DNS rebinding (hostname público resolvendo para IP
 * privado) não é detectado, como no adaptador HTTP — ver ADR 0003/0004.
 */

const BLOCK_MARKERS = [
  "captcha",
  "verify you are human",
  "verifique que você é humano",
  "access denied",
  "acesso negado",
  "are you a robot",
  "unusual traffic",
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function assertRobotsAllows(
  parsed: URL,
  http: { get: (u: string) => Promise<{ text: string }> },
  userAgent: string,
): Promise<void> {
  try {
    const { text } = await http.get(`${parsed.origin}/robots.txt`);
    const rules = parseRobots(text, userAgent);
    if (!isAllowed(rules, parsed.pathname)) {
      throw new Error(`robots.txt de ${parsed.origin} proíbe coletar ${parsed.pathname}`);
    }
  } catch (error) {
    if ((error as Error).message.includes("robots.txt")) throw error;
    // robots.txt inacessível (inclusive fixture local sem allowPrivateHosts
    // na porta HTTP): segue com as demais salvaguardas.
  }
}

/**
 * Uma requisição do browser pode sair? Só http/https/ws/wss para host
 * público; com allowPrivateHosts (teste), também o host:porta exato do
 * alvo. data:/blob:/about: são internos à página e passam; qualquer outro
 * esquema (file:, ftp:…) é abortado.
 */
function isRequestAllowed(
  requestUrl: string,
  target: URL,
  allowPrivateHosts: boolean,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return false;
  }
  if (parsed.protocol === "data:" || parsed.protocol === "blob:" || parsed.protocol === "about:") {
    return true;
  }
  if (!["http:", "https:", "ws:", "wss:"].includes(parsed.protocol)) return false;
  if (parsed.username || parsed.password) return false;
  if (!isPrivateOrReservedHost(parsed.hostname)) return true;
  return allowPrivateHosts && parsed.host === target.host;
}

export const browserCollector: CollectorPort = {
  name: "browser",
  version: "0.1.0",
  description: "Coleta páginas públicas renderizadas com JavaScript via Playwright.",
  async *collect(target, ctx) {
    const options = target.options ?? {};
    const allowPrivateHosts = options.allowPrivateHosts === true;
    const userAgent = ctx.userAgent ?? DEFAULT_USER_AGENT;
    // Recusa host privado/local antes de qualquer rede ou browser.
    const parsedTarget = assertPublicHttpUrl(target.url, { allowPrivateHosts });
    await assertRobotsAllows(parsedTarget, ctx.http, userAgent);

    // Import dinâmico: o núcleo e os demais coletores funcionam sem o
    // Playwright/browsers instalados.
    let chromium: typeof import("playwright").chromium;
    try {
      ({ chromium } = await import("playwright"));
    } catch {
      throw new Error(
        "Playwright não instalado. Rode: npm install && npx playwright install chromium",
      );
    }

    const browser = await chromium.launch({ headless: options.headless !== false });
    try {
      const context = await browser.newContext({
        userAgent,
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      const blockedPrivateRequests: string[] = [];
      // Interceptação via CDP Fetch: pausa cada requisição — inclusive
      // cada salto de redirecionamento e sub-recursos — antes de ela sair
      // para a rede. (page.route não intercepta saltos de redirect.)
      const cdp = await context.newCDPSession(page);
      cdp.on("Fetch.requestPaused", (event) => {
        const requestUrl = event.request.url;
        const allowed = isRequestAllowed(requestUrl, parsedTarget, allowPrivateHosts);
        if (!allowed) blockedPrivateRequests.push(requestUrl);
        const command = allowed
          ? cdp.send("Fetch.continueRequest", { requestId: event.requestId })
          : cdp.send("Fetch.failRequest", {
              requestId: event.requestId,
              errorReason: "BlockedByClient",
            });
        // Requisição pode já ter sido cancelada (página fechando etc.).
        command.catch(() => undefined);
      });
      await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
      const response = await page.goto(target.url, { waitUntil: "domcontentloaded" });
      // Defesa em profundidade: se algum redirecionamento escapar da
      // interceptação, o destino final ainda é validado antes de extrair.
      assertPublicHttpUrl(page.url(), {
        allowPrivateHosts:
          allowPrivateHosts && new URL(page.url()).host === parsedTarget.host,
      });
      if (
        response &&
        (response.status() === 401 || response.status() === 403 || response.status() === 429)
      ) {
        throw new Error(
          `Acesso negado/limitado (${response.status()}) em ${target.url} — sem bypass; fonte fora do escopo`,
        );
      }
      if (typeof options.waitForSelector === "string") {
        await page.waitForSelector(options.waitForSelector);
      }
      const delayMs = Number(options.delayMs ?? 0);
      if (delayMs > 0) await sleep(delayMs);

      const extracted = await page.evaluate((maxLinks: number) => {
        const meta = (key: string) =>
          document
            .querySelector(`meta[name="${key}"], meta[property="${key}"]`)
            ?.getAttribute("content") ?? undefined;
        const links = Array.from(document.querySelectorAll("a[href]"))
          .map((a) => ({
            href: (a as HTMLAnchorElement).href,
            text: (a.textContent ?? "").trim().slice(0, 200),
          }))
          .filter((l) => l.href.startsWith("http"))
          .slice(0, maxLinks);
        return {
          title: document.title || undefined,
          url: location.href,
          lang: document.documentElement.lang || undefined,
          description: meta("description") ?? meta("og:description"),
          publishedAt: meta("article:published_time"),
          text: (document.body?.innerText ?? "").trim(),
          links,
        };
      }, Number(options.maxLinks ?? 100));

      const haystack = `${extracted.title ?? ""}\n${extracted.text.slice(0, 2000)}`.toLowerCase();
      if (BLOCK_MARKERS.some((marker) => haystack.includes(marker))) {
        throw new Error(
          `Página bloqueou automação (CAPTCHA/anti-bot) em ${target.url} — coleta interrompida, sem contorno`,
        );
      }

      if (typeof options.screenshotPath === "string") {
        await page.screenshot({ path: options.screenshotPath, fullPage: true });
      }

      const parsedDate = extracted.publishedAt ? new Date(extracted.publishedAt) : null;
      const item: RawItem = {
        url: extracted.url,
        ...(extracted.title ? { title: extracted.title } : {}),
        ...(parsedDate && !Number.isNaN(parsedDate.getTime())
          ? { publishedAt: parsedDate.toISOString() }
          : {}),
        content: extracted.text,
        metadata: {
          pageUrl: target.url,
          renderedWith: "playwright/chromium",
          links: extracted.links,
          ...(blockedPrivateRequests.length > 0
            ? { blockedPrivateRequests }
            : {}),
          ...(extracted.description ? { description: extracted.description } : {}),
          ...(extracted.lang ? { lang: extracted.lang } : {}),
          ...(typeof options.screenshotPath === "string"
            ? { screenshotPath: options.screenshotPath }
            : {}),
        },
      };
      yield item;
    } finally {
      await browser.close();
    }
  },
};
