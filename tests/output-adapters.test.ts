import { test } from "node:test";
import assert from "node:assert/strict";
import { CompositeSink, MemorySink, StdoutSink, WebhookSink } from "../src/index.js";
import type { NormalizedRecord } from "../src/index.js";

const record: NormalizedRecord = {
  id: "abc123",
  source: { name: "Exemplo", url: "https://exemplo.org/1" },
  collector: { name: "fixture", version: "1.0.0" },
  collectedAt: "2026-12-17T12:00:00.000Z",
  content: "conteúdo",
  contentHash: "0".repeat(64),
  metadata: {},
};

test("StdoutSink escreve um JSON por linha no fluxo injetado", async () => {
  const chunks: string[] = [];
  const sink = new StdoutSink({ write: (c) => chunks.push(c) });
  await sink.append(record);
  assert.equal(chunks.length, 1);
  assert.equal(JSON.parse(chunks[0]).id, "abc123");
  assert.deepEqual([...(await sink.knownIds())], []);
});

test("WebhookSink faz POST JSON com segredo só via ambiente", async () => {
  process.env.TESTE_WEBHOOK_SECRET = "segredo-de-teste";
  const calls: { url: string; init: RequestInit }[] = [];
  const sink = new WebhookSink({
    url: "https://receptor.exemplo.org/registros",
    authEnv: "TESTE_WEBHOOK_SECRET",
    fetchFn: async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(null, { status: 202 });
    },
  });
  await sink.append(record);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, "POST");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.authorization, "Bearer segredo-de-teste");
  assert.equal(JSON.parse(String(calls[0].init.body)).id, "abc123");
  delete process.env.TESTE_WEBHOOK_SECRET;
});

test("WebhookSink propaga falha e exige a variável do segredo", async () => {
  const failing = new WebhookSink({
    url: "https://receptor.exemplo.org/registros",
    fetchFn: async () => new Response(null, { status: 500 }),
  });
  await assert.rejects(() => failing.append(record), /HTTP 500/);

  const missingSecret = new WebhookSink({
    url: "https://receptor.exemplo.org/registros",
    authEnv: "VARIAVEL_QUE_NAO_EXISTE",
    fetchFn: async () => new Response(null, { status: 200 }),
  });
  await assert.rejects(() => missingSecret.append(record), /não definida/);
  assert.throws(() => new WebhookSink({ url: "ftp://exemplo.org/x" }), /não permitido/);
});

test("CompositeSink entrega a todos os destinos e une knownIds", async () => {
  const a = new MemorySink();
  const b = new MemorySink();
  const composite = new CompositeSink([a, b]);
  await composite.append(record);
  assert.equal(a.records.length, 1);
  assert.equal(b.records.length, 1);
  assert.deepEqual([...(await composite.knownIds())], ["abc123"]);
});
