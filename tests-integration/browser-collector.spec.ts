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
 * Nenhum site externo é acessado: um servidor HTTP local serve a página
 * que injeta conteúdo via JavaScript.
 */

const here = dirname(fileURLToPath(import.meta.url));
let server: Server;
let baseUrl: string;

test.beforeAll(async () => {
  const html = await readFile(join(here, "fixtures", "pagina-js.html"), "utf8");
  server = createServer((req, res) => {
    if (req.url === "/robots.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nAllow: /\n");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("servidor sem porta");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function collect(url: string): Promise<RawItem[]> {
  const ctx = { http: createHttpClient({ userAgent: "osint-collector-test/0.1" }) };
  const items: RawItem[] = [];
  for await (const item of browserCollector.collect({ collector: "browser", url }, ctx)) {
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
