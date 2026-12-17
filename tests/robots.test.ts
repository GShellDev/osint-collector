import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRobots, isAllowed } from "../src/adapters/http/robots.js";
import { extractPage } from "../src/adapters/collectors/web-page/index.js";

test("robots.txt: regra específica vence a genérica", () => {
  const rules = parseRobots(
    "User-agent: *\nDisallow: /privado/\n\nUser-agent: osint-collector\nDisallow: /api/\n",
    "osint-collector/0.1",
  );
  assert.equal(isAllowed(rules, "/api/dados"), false);
  assert.equal(isAllowed(rules, "/privado/x"), true);
  assert.equal(isAllowed(rules, "/publico"), true);
});

test("extractPage extrai título, metadados e texto sem scripts", () => {
  const item = extractPage(
    `<html lang="pt-BR"><head><title>Página</title>
     <meta name="description" content="Descrição">
     <link rel="canonical" href="https://exemplo.org/canonica"></head>
     <body><script>segredo()</script><p>Texto visível</p></body></html>`,
    "https://exemplo.org/original",
  );
  assert.equal(item.title, "Página");
  assert.equal(item.url, "https://exemplo.org/canonica");
  assert.equal(item.metadata?.description, "Descrição");
  assert.match(item.content, /Texto visível/);
  assert.doesNotMatch(item.content, /segredo/);
});
