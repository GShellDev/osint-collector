import { test, expect } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { browserCollector } from "../src/adapters/collectors/browser/index.js";
import { createHttpClient } from "../src/adapters/http/fetch-http.js";
import type { RawItem } from "../src/core/types.js";

/**
 * Testes de integração do coletor via browser contra fixture local.
 * Nenhum site externo é acessado: um servidor HTTP local serve as páginas.
 *
 * A fixture roda em 127.0.0.1, host que o coletor recusa por padrão
 * (ADR 0003/0004) — por isso os testes ligam explicitamente a opção
 * insegura de teste `allowPrivateHosts` (no alvo e na porta HTTP do
 * robots.txt). Sem ela, coletar a fixture deve falhar, e é isso que um
 * dos testes verifica.
 */

const here = dirname(fileURLToPath(import.meta.url));
let server: Server;
let baseUrl: string;
let port: number;
/** Requisições que chegaram ao servidor, para provar bloqueios. */
let hits: { url: string; host: string; userAgent: string }[] = [];

test.beforeAll(async () => {
  const paginaJs = await readFile(join(here, "fixtures", "pagina-js.html"), "utf8");
  const paginaSub = await readFile(
    join(here, "fixtures", "pagina-subrequisicao.html"),
    "utf8",
  );
  server = createServer((req, res) => {
    hits.push({
      url: req.url ?? "",
      host: req.headers.host ?? "",
      userAgent: req.headers["user-agent"] ?? "",
    });
    if (req.url === "/robots.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nAllow: /pagina\nAllow: /subrequisicao\nDisallow: /proibida\n");
      return;
    }
    if (req.url === "/ok") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("permitido");
      return;
    }
    if (req.url === "/segredo") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("segredo-local");
      return;
    }
    if (req.url === "/redir-local") {
      // Redireciona para outro host local (localhost, mesmo servidor).
      res.writeHead(302, { location: `http://localhost:${port}/segredo` });
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(req.url === "/subrequisicao" ? paginaSub : paginaJs);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("servidor sem porta");
  port = address.port;
  baseUrl = `http://127.0.0.1:${port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test.beforeEach(() => {
  hits = [];
});

interface CollectOverrides {
  options?: Record<string, unknown>;
  userAgent?: string;
  allowPrivateHosts?: boolean;
}

async function collect(url: string, overrides: CollectOverrides = {}): Promise<RawItem[]> {
  const allowPrivateHosts = overrides.allowPrivateHosts ?? true;
  const userAgent = overrides.userAgent ?? "osint-collector-test/0.1";
  const ctx = {
    http: createHttpClient({ userAgent, allowPrivateHosts, minIntervalPerHostMs: 0 }),
    userAgent,
  };
  const items: RawItem[] = [];
  for await (const item of browserCollector.collect(
    {
      collector: "browser",
      url,
      options: { ...(allowPrivateHosts ? { allowPrivateHosts: true } : {}), ...overrides.options },
    },
    ctx,
  )) {
    items.push(item);
  }
  return items;
}

test("extrai conteúdo renderizado via JavaScript com metadados e links", async () => {
  const items = await collect(`${baseUrl}/pagina`);
  expect(items).toHaveLength(1);
  expect(items[0].title).toBe("Página fixture");
  expect(items[0].content).toContain("Conteúdo injetado via JavaScript.");
  expect(items[0].metadata?.description).toBe("Página local de teste de integração");
  const links = items[0].metadata?.links as { href: string }[];
  expect(links.some((l) => l.href.endsWith("/outra"))).toBe(true);
});

test("página fixture também abre direto no Playwright Test", async ({ page }) => {
  await page.goto(`${baseUrl}/pagina`);
  await expect(page.locator("#titulo")).toHaveText("Título renderizado");
});

test("sem allowPrivateHosts, coletar localhost/IP privado falha antes de navegar", async () => {
  await expect(
    collect(`${baseUrl}/pagina`, { allowPrivateHosts: false }),
  ).rejects.toThrow(/Host privado\/local recusado: 127\.0\.0\.1/);
  await expect(
    collect(`http://localhost:${port}/pagina`, { allowPrivateHosts: false }),
  ).rejects.toThrow(/Host privado\/local recusado: localhost/);
  await expect(
    collect("http://169.254.169.254/latest/meta-data/", { allowPrivateHosts: false }),
  ).rejects.toThrow(/Host privado\/local recusado/);
  // Nenhuma requisição chegou ao servidor fixture.
  expect(hits).toHaveLength(0);
});

test("sub-requisição a outro host local é bloqueada; mesma origem passa", async () => {
  const items = await collect(`${baseUrl}/subrequisicao`, {
    options: { delayMs: 800 },
  });
  expect(items).toHaveLength(1);
  expect(items[0].content).toContain("mesma origem: permitido");
  expect(items[0].content).toContain("host local: bloqueada");
  expect(items[0].content).not.toContain("segredo-local");
  // O servidor nunca recebeu /segredo, e o bloqueio fica nos metadados.
  expect(hits.some((h) => h.url === "/segredo")).toBe(false);
  const blocked = items[0].metadata?.blockedPrivateRequests as string[];
  expect(blocked.some((u) => u.includes("localhost") && u.endsWith("/segredo"))).toBe(true);
});

test("redirecionamento para outro host local é bloqueado", async () => {
  await expect(collect(`${baseUrl}/redir-local`)).rejects.toThrow();
  expect(hits.some((h) => h.url === "/segredo")).toBe(false);
});

test("User-Agent do browser é o do contexto/composição, não o do ambiente", async () => {
  const previous = process.env.OSINT_USER_AGENT;
  process.env.OSINT_USER_AGENT = "agente-do-ambiente/9.9 (não deve ser usado)";
  try {
    await collect(`${baseUrl}/pagina`, {
      userAgent: "osint-collector-test/2.0 (+contato: teste@exemplo.org)",
    });
  } finally {
    if (previous === undefined) delete process.env.OSINT_USER_AGENT;
    else process.env.OSINT_USER_AGENT = previous;
  }
  const pageHit = hits.find((h) => h.url === "/pagina");
  expect(pageHit?.userAgent).toBe("osint-collector-test/2.0 (+contato: teste@exemplo.org)");
});

test("robots.txt da fixture continua respeitado com allowPrivateHosts", async () => {
  await expect(collect(`${baseUrl}/proibida`)).rejects.toThrow(/robots\.txt .* proíbe/);
});
