import type { HttpClient } from "../../core/ports.js";
import { parseRobots, isAllowed } from "./robots.js";
import { assertPublicHttpUrl } from "./public-host.js";

export interface HttpClientOptions {
  /** User-Agent identificável (nome + contato). Obrigatório por política do projeto. */
  userAgent: string;
  /** Timeout por requisição, em ms. Padrão: 15_000. */
  timeoutMs?: number;
  /** Intervalo mínimo entre requisições ao mesmo host, em ms. Padrão: 1_000. */
  minIntervalPerHostMs?: number;
  /** Respeitar robots.txt. Padrão: true. Desligar exige justificativa registrada. */
  respectRobots?: boolean;
  /** Máximo de redirecionamentos seguidos manualmente. Padrão: 5. */
  maxRedirects?: number;
  /**
   * Teto de bytes do corpo da resposta, lido em fluxo e abortado ao
   * exceder (sem registro parcial). Padrão: 5 MiB.
   */
  maxResponseBytes?: number;
  /**
   * INSEGURO — só para testes com fixtures locais: permite hosts
   * privados/locais, desligando a recusa do ADR 0003. Nunca usar em
   * produção; a CLI não expõe esta opção.
   */
  allowPrivateHosts?: boolean;
  /** Função fetch injetável (testes). Padrão: fetch global do Node. */
  fetchFn?: typeof fetch;
}

export const DEFAULT_MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_REDIRECTS = 5;
/** Teto de leitura do robots.txt; além dele, lê-se só o prefixo (RFC 9309). */
const ROBOTS_MAX_BYTES = 512 * 1024;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Lê o corpo em fluxo contando bytes. Com `truncate: false` (resposta de
 * coleta), exceder o teto cancela a leitura e lança erro claro — nada é
 * devolvido parcial. Com `truncate: true` (robots.txt), devolve o prefixo
 * até o teto. Decodificação UTF-8 incremental (multibyte cortado entre
 * chunks não quebra).
 */
async function readBodyCapped(
  res: Response,
  maxBytes: number,
  context: string,
  truncate: boolean,
): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (!truncate && Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    throw new Error(
      `Resposta de ${context} excede o limite de ${maxBytes} bytes ` +
        `(content-length ${declared}) — coleta abortada, sem registro parcial`,
    );
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let received = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        if (!truncate) {
          await reader.cancel().catch(() => undefined);
          throw new Error(
            `Resposta de ${context} excede o limite de ${maxBytes} bytes ` +
              `(já recebidos ${received}) — coleta abortada, sem registro parcial`,
          );
        }
        const keep = value.byteLength - (received - maxBytes);
        text += decoder.decode(value.subarray(0, keep), { stream: true });
        await reader.cancel().catch(() => undefined);
        break;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  text += decoder.decode();
  return text;
}

/**
 * Adaptador HTTP (implementa HttpPort): cliente único de todos os coletores. Centraliza as salvaguardas:
 * robots.txt, rate limiting por host, timeout, User-Agent identificável,
 * recusa de hosts privados/locais e teto de tamanho da resposta. Nenhum
 * coletor faz requisição fora daqui. Não há bypass de paywall, login ou
 * CAPTCHA: resposta 401/403/429 é erro reportado, nunca contornado.
 *
 * Redirecionamentos são seguidos manualmente (máx. `maxRedirects`): cada
 * `Location` passa pela mesma validação de host público e reaplica
 * robots.txt e rate limiting do novo host — um destino público não pode
 * redirecionar a coleta para a rede local (SSRF). Limite restante: DNS
 * rebinding (hostname público resolvendo para IP privado) não é detectado;
 * ver public-host.ts e ADR 0003.
 */
export function createHttpClient(options: HttpClientOptions): HttpClient {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const minInterval = options.minIntervalPerHostMs ?? 1_000;
  const respectRobots = options.respectRobots ?? true;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  if (!Number.isInteger(maxRedirects) || maxRedirects < 0) {
    throw new Error(`maxRedirects inválido: ${options.maxRedirects} (inteiro ≥ 0)`);
  }
  if (!Number.isInteger(maxResponseBytes) || maxResponseBytes <= 0) {
    throw new Error(`maxResponseBytes inválido: ${options.maxResponseBytes} (inteiro > 0)`);
  }
  const fetchFn = options.fetchFn ?? fetch;
  const lastRequestAt = new Map<string, number>();
  const robotsCache = new Map<string, ReturnType<typeof parseRobots> | null>();

  async function throttle(host: string): Promise<void> {
    const last = lastRequestAt.get(host) ?? 0;
    const wait = last + minInterval - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt.set(host, Date.now());
  }

  async function checkRobots(url: URL): Promise<void> {
    if (!respectRobots) return;
    const origin = url.origin;
    if (!robotsCache.has(origin)) {
      try {
        const res = await fetchFn(`${origin}/robots.txt`, {
          headers: { "user-agent": options.userAgent },
          signal: AbortSignal.timeout(timeoutMs),
          redirect: "manual",
        });
        // robots.txt que redireciona não é seguido: sem regras legíveis na
        // origem, segue com rate limiting (mesmo tratamento de inacessível).
        robotsCache.set(
          origin,
          res.ok
            ? parseRobots(
                await readBodyCapped(res, ROBOTS_MAX_BYTES, `${origin}/robots.txt`, true),
                options.userAgent,
              )
            : null,
        );
        if (!res.ok) await res.body?.cancel().catch(() => undefined);
      } catch {
        robotsCache.set(origin, null); // sem robots.txt acessível: segue com rate limiting
      }
    }
    const rules = robotsCache.get(origin);
    if (rules && !isAllowed(rules, url.pathname)) {
      throw new Error(`robots.txt de ${origin} proíbe coletar ${url.pathname}`);
    }
  }

  return {
    async get(url, init) {
      let current = assertPublicHttpUrl(url, options);
      for (let hop = 0; ; hop++) {
        await checkRobots(current);
        await throttle(current.host);
        const res = await fetchFn(current, {
          headers: { "user-agent": options.userAgent, accept: "*/*", ...init?.headers },
          signal: AbortSignal.timeout(timeoutMs),
          redirect: "manual",
        });

        if (REDIRECT_STATUSES.has(res.status)) {
          const location = res.headers.get("location");
          await res.body?.cancel().catch(() => undefined);
          if (!location) {
            throw new Error(`HTTP ${res.status} sem Location em ${current}`);
          }
          if (hop >= maxRedirects) {
            throw new Error(
              `Redirecionamentos demais (máx. ${maxRedirects}) a partir de ${url} — último destino ${current}`,
            );
          }
          // Revalida o destino como uma URL nova: host público, protocolo
          // e credenciais; robots/rate limiting reaplicam no próximo giro.
          current = assertPublicHttpUrl(new URL(location, current).toString(), options);
          continue;
        }

        if (res.status === 401 || res.status === 403) {
          await res.body?.cancel().catch(() => undefined);
          throw new Error(
            `Acesso negado (${res.status}) em ${current} — sem bypass; verifique termos/credencial da fonte`,
          );
        }
        if (res.status === 429) {
          await res.body?.cancel().catch(() => undefined);
          throw new Error(
            `Rate limit da fonte (429) em ${current} — reduza a frequência e tente depois`,
          );
        }
        if (!res.ok) {
          await res.body?.cancel().catch(() => undefined);
          throw new Error(`HTTP ${res.status} em ${current}`);
        }
        const text = await readBodyCapped(res, maxResponseBytes, String(current), false);
        return { status: res.status, headers: res.headers, text };
      }
    },
  };
}
