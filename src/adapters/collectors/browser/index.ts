import type { CollectorPort, RawItem } from "../../../core/ports.js";
import { parseRobots, isAllowed } from "../../http/robots.js";

/**
 * Coletor via browser automatizado (Playwright), para páginas públicas que
 * só renderizam conteúdo com JavaScript. Ver README.md deste módulo e
 * docs/adr/0004-coleta-via-browser.md para os limites.
 *
 * Salvaguardas (inegociáveis):
 * - só páginas públicas, sem login;
 * - sem bypass de CAPTCHA, paywall ou bloqueio anti-bot: se a página
 *   bloquear automação, o coletor registra a falha e para;
 * - robots.txt verificado antes de navegar;
 * - User-Agent identificável, timeouts e delay entre páginas;
 * - screenshot/trace apenas como evidência opcional, desligados por padrão.
 *
 * Opções (target.options):
 * - waitForSelector: seletor CSS a aguardar após o carregamento.
 * - delayMs: espera adicional antes de extrair (padrão 0; use com rate limiting).
 * - screenshotPath: caminho para salvar screenshot de evidência (opcional).
 * - maxLinks: máximo de links incluídos nos metadados (padrão 100).
 * - headless: padrão true.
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
  url: string,
  http: { get: (u: string) => Promise<{ text: string }> },
  userAgent: string,
): Promise<void> {
  const parsed = new URL(url);
  // Páginas-fixture locais de teste não têm robots.txt; hosts públicos, sim.
  if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") return;
  try {
    const { text } = await http.get(`${parsed.origin}/robots.txt`);
    const rules = parseRobots(text, userAgent);
    if (!isAllowed(rules, parsed.pathname)) {
      throw new Error(`robots.txt de ${parsed.origin} proíbe coletar ${parsed.pathname}`);
    }
  } catch (error) {
    if ((error as Error).message.includes("robots.txt")) throw error;
    // robots.txt inacessível: segue com as demais salvaguardas.
  }
}

export const browserCollector: CollectorPort = {
  name: "browser",
  version: "0.1.0",
  description: "Coleta páginas públicas renderizadas com JavaScript via Playwright.",
  async *collect(target, ctx) {
    const options = target.options ?? {};
    const userAgent =
      process.env.OSINT_USER_AGENT ?? "osint-collector/0.1 (defina OSINT_USER_AGENT com contato)";
    await assertRobotsAllows(target.url, ctx.http, userAgent);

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
      const page = await browser.newPage({ userAgent });
      page.setDefaultTimeout(15_000);
      const response = await page.goto(target.url, { waitUntil: "domcontentloaded" });
      if (response && (response.status() === 401 || response.status() === 403)) {
        throw new Error(
          `Acesso negado (${response.status()}) em ${target.url} — sem bypass; fonte fora do escopo`,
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
