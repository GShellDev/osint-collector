import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CompositeSink,
  JsonlStore,
  MemorySink,
  StdoutSink,
  WebhookSink,
  runTarget,
  type CollectorPort,
  type NormalizedRecord,
  type RecordSinkPort,
} from "../src/index.js";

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

test("CompositeSink entrega a todos os destinos; knownIds é a interseção", async () => {
  const a = new MemorySink();
  const b = new MemorySink();
  const composite = new CompositeSink([a, b]);
  await composite.append(record);
  assert.equal(a.records.length, 1);
  assert.equal(b.records.length, 1);
  assert.deepEqual([...(await composite.knownIds())], ["abc123"]);

  // Registro que só um destino conhece NÃO é duplicado para o composto:
  // é a interseção que o pipeline usa para pular, não a união.
  const other = { ...record, id: "so-no-a" };
  await a.append(other);
  assert.deepEqual([...(await composite.knownIds())], ["abc123"]);
  await composite.append(other); // entrega só a quem falta (b), sem duplicar em a
  assert.equal(a.records.filter((r) => r.id === "so-no-a").length, 1);
  assert.equal(b.records.filter((r) => r.id === "so-no-a").length, 1);
  assert.deepEqual([...(await composite.knownIds())].sort(), ["abc123", "so-no-a"]);
});

/** Destino sem memória, como webhook/stdout, com falha configurável. */
class FlakySink implements RecordSinkPort {
  received: string[] = [];
  attempts = 0;
  constructor(public failuresBeforeSuccess = 0) {}
  async knownIds(): Promise<Set<string>> {
    return new Set();
  }
  async append(r: NormalizedRecord): Promise<void> {
    this.attempts++;
    if (this.failuresBeforeSuccess > 0) {
      this.failuresBeforeSuccess--;
      throw new Error("receptor fora do ar");
    }
    this.received.push(r.id);
  }
}

test("CompositeSink: falha num destino não mascara, não bloqueia os demais e permite reentrega", async () => {
  const memory = new MemorySink();
  const flaky = new FlakySink(1);
  // Destino que falha vem primeiro: o segundo ainda recebe nesta execução.
  const composite = new CompositeSink([flaky, memory]);

  await assert.rejects(
    () => composite.append(record),
    /Falha ao entregar registro abc123 a 1 de 2 destinos \(destino 1: receptor fora do ar\)/,
  );
  assert.equal(memory.records.length, 1);
  assert.deepEqual(flaky.received, []);

  // Reentrega (mesma instância): só quem faltava recebe; sem duplicar.
  await composite.append(record);
  assert.deepEqual(flaky.received, ["abc123"]);
  assert.equal(memory.records.length, 1);

  // Terceira vez na mesma instância: todos já têm, nada é reenviado.
  await composite.append(record);
  assert.equal(flaky.attempts, 2);
  assert.equal(memory.records.length, 1);
});

test("CompositeSink: destino sem memória recebe de novo em nova instância (receptor deduplica)", async () => {
  const memory = new MemorySink();
  const flaky = new FlakySink();
  await new CompositeSink([memory, flaky]).append(record);
  // Nova execução = nova instância: memória/JSONL não duplica, mas o
  // destino sem memória recebe outra vez — o receptor deduplica pelo id.
  await new CompositeSink([memory, flaky]).append(record);
  assert.equal(memory.records.length, 1);
  assert.deepEqual(flaky.received, ["abc123", "abc123"]);
});

const fakeCollector: CollectorPort = {
  name: "fake",
  version: "0.0.1",
  description: "coletor de teste",
  async *collect() {
    yield { url: "https://exemplo.org/1", content: "conteúdo um" };
  },
};
const target = { collector: "fake", url: "https://exemplo.org/", sourceName: "Exemplo" };
const ctx = {
  http: { get: async () => { throw new Error("sem rede nos testes"); } },
  userAgent: "osint-collector-test/0.1",
};

test("pipeline: registro pré-existente no JSONL é entregue ao webhook adicionado depois", async () => {
  const dir = await mkdtemp(join(tmpdir(), "osint-composite-"));
  const file = join(dir, "records.jsonl");

  // Coleta anterior só com --out.
  const first = await runTarget(target, fakeCollector, ctx, new JsonlStore(file));
  assert.deepEqual([first.stored, first.duplicates], [1, 0]);

  // Webhook entra depois: recebe o registro que já estava no JSONL,
  // e o JSONL não ganha linha duplicada.
  const posts: string[] = [];
  const webhook = new WebhookSink({
    url: "https://receptor.exemplo.org/registros",
    fetchFn: async (_url, init) => {
      posts.push(JSON.parse(String(init?.body)).id);
      return new Response(null, { status: 202 });
    },
  });
  const composite = new CompositeSink([new JsonlStore(file), webhook]);
  const second = await runTarget(target, fakeCollector, ctx, composite);
  assert.deepEqual([second.stored, second.duplicates], [1, 0]);
  assert.equal(posts.length, 1);
  assert.equal((await readFile(file, "utf8")).trim().split("\n").length, 1);

  // Mesma instância de novo: todos já têm (cache da instância) → duplicado.
  const third = await runTarget(target, fakeCollector, ctx, composite);
  assert.deepEqual([third.stored, third.duplicates], [0, 1]);
  assert.equal(posts.length, 1);
});

test("pipeline: falha do webhook após gravar no JSONL permite reentrega sem duplicar", async () => {
  const dir = await mkdtemp(join(tmpdir(), "osint-composite-"));
  const file = join(dir, "records.jsonl");
  let webhookDown = true;
  const posts: string[] = [];
  const webhook = new WebhookSink({
    url: "https://receptor.exemplo.org/registros",
    fetchFn: async (_url, init) => {
      if (webhookDown) return new Response(null, { status: 503 });
      posts.push(JSON.parse(String(init?.body)).id);
      return new Response(null, { status: 202 });
    },
  });

  // JSONL grava, webhook falha: erro propaga (nunca silencioso).
  await assert.rejects(
    () =>
      runTarget(
        target,
        fakeCollector,
        ctx,
        new CompositeSink([new JsonlStore(file), webhook]),
      ),
    /Falha ao entregar registro .*\(destino 2: Webhook respondeu HTTP 503/,
  );
  assert.equal((await readFile(file, "utf8")).trim().split("\n").length, 1);
  assert.equal(posts.length, 0);

  // Execução seguinte (nova instância, receptor de volta): reentrega ao
  // webhook, JSONL continua com uma linha só.
  webhookDown = false;
  const retry = await runTarget(
    target,
    fakeCollector,
    ctx,
    new CompositeSink([new JsonlStore(file), webhook]),
  );
  assert.deepEqual([retry.stored, retry.duplicates], [1, 0]);
  assert.equal(posts.length, 1);
  assert.equal((await readFile(file, "utf8")).trim().split("\n").length, 1);
});
