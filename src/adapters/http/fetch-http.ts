import type { HttpClient } from "../../core/ports.js";
import { parseRobots, isAllowed } from "./robots.js";

export interface HttpClientOptions {
  /** User-Agent identificável (nome + contato). Obrigatório por política do projeto. */
  userAgent: string;
  /** Timeout por requisição, em ms. Padrão: 15_000. */
  timeoutMs?: number;
  /** Intervalo mínimo entre requisições ao mesmo host, em ms. Padrão: 1_000. */
  minIntervalPerHostMs?: number;
  /** Respeitar robots.txt. Padrão: true. Desligar exige justificativa registrada. */
  respectRobots?: boolean;
  /** Função fetch injetável (testes). Padrão: fetch global do Node. */
  fetchFn?: typeof fetch;
}

const PRIVATE_HOST =
  /^(localhost|.*\.local|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|::1)$/i;

function assertPublicHttpUrl(url: string): URL {
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Protocolo não permitido: ${parsed.protocol} (só http/https)`);
  }
  if (PRIVATE_HOST.test(parsed.hostname)) {
    throw new Error(`Host privado/local recusado: ${parsed.hostname}`);
  }
  return parsed;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Adaptador HTTP (implementa HttpPort): cliente único de todos os coletores. Centraliza as salvaguardas:
 * robots.txt, rate limiting por host, timeout, User-Agent identificável e
 * recusa de hosts privados. Nenhum coletor faz requisição fora daqui.
 * Não há bypass de paywall, login ou CAPTCHA: resposta 401/403/429 é erro
 * reportado, nunca contornado.
 */
export function createHttpClient(options: HttpClientOptions): HttpClient {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const minInterval = options.minIntervalPerHostMs ?? 1_000;
  const respectRobots = options.respectRobots ?? true;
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
        });
        robotsCache.set(origin, res.ok ? parseRobots(await res.text(), options.userAgent) : null);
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
      const parsed = assertPublicHttpUrl(url);
      await checkRobots(parsed);
      await throttle(parsed.host);
      const res = await fetchFn(parsed, {
        headers: { "user-agent": options.userAgent, accept: "*/*", ...init?.headers },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "follow",
      });
      const text = await res.text();
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Acesso negado (${res.status}) em ${url} — sem bypass; verifique termos/credencial da fonte`);
      }
      if (res.status === 429) {
        throw new Error(`Rate limit da fonte (429) em ${url} — reduza a frequência e tente depois`);
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} em ${url}`);
      }
      return { status: res.status, headers: res.headers, text };
    },
  };
}
