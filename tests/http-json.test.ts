import { test } from "node:test";
import assert from "node:assert/strict";
import { mapJsonItems } from "../src/adapters/collectors/http-json/index.js";

test("mapJsonItems usa itemsPath e mapeamento de campos", () => {
  const payload = {
    data: {
      results: [
        { titulo: "Notícia", link: "https://exemplo.org/n", publicado_em: "2026-12-17", resumo: "Texto" },
      ],
    },
  };
  const items = mapJsonItems(payload, "https://api.exemplo.org/", {
    itemsPath: "data.results",
    fields: { title: "titulo", url: "link", publishedAt: "publicado_em", content: "resumo" },
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Notícia");
  assert.equal(items[0].url, "https://exemplo.org/n");
  assert.equal(items[0].content, "Texto");
});

test("mapJsonItems aceita array na raiz com nomes comuns", () => {
  const items = mapJsonItems(
    [{ title: "A", url: "https://exemplo.org/a", description: "d" }],
    "https://api.exemplo.org/",
    {},
  );
  assert.equal(items[0].title, "A");
  assert.equal(items[0].content, "d");
});
