import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize, runTarget } from "../src/core/pipeline.js";
import { JsonlStore } from "../src/adapters/storage/jsonl/index.js";
import type { CollectorPort } from "../src/core/ports.js";

const fakeCollector: CollectorPort = {
  name: "fake",
  version: "0.0.1",
  description: "coletor de teste",
  async *collect() {
    yield { url: "https://exemplo.org/1", title: "Um", content: "conteúdo   um" };
    yield { url: "https://exemplo.org/2", content: "conteúdo dois" };
  },
};

const target = { collector: "fake", url: "https://exemplo.org/", sourceName: "Exemplo" };
const ctx = {
  http: { get: async () => { throw new Error("sem rede nos testes"); } },
  userAgent: "osint-collector-test/0.1",
};

test("normalize anexa proveniência e hash estável", () => {
  const record = normalize(
    { url: "https://exemplo.org/1", content: "a  b" },
    target,
    fakeCollector,
    new Date("2026-12-17T12:00:00Z"),
  );
  assert.equal(record.source.name, "Exemplo");
  assert.equal(record.collector.name, "fake");
  assert.equal(record.collectedAt, "2026-12-17T12:00:00.000Z");
  assert.match(record.contentHash, /^[0-9a-f]{64}$/);
  assert.equal(record.content, "a b");
});

test("runTarget grava JSONL e deduplica na segunda execução", async () => {
  const dir = await mkdtemp(join(tmpdir(), "osint-"));
  const store = new JsonlStore(join(dir, "records.jsonl"));

  const first = await runTarget(target, fakeCollector, ctx, store);
  assert.deepEqual([first.collected, first.stored, first.duplicates], [2, 2, 0]);

  const second = await runTarget(target, fakeCollector, ctx, store);
  assert.deepEqual([second.collected, second.stored, second.duplicates], [2, 0, 2]);

  const lines = (await readFile(join(dir, "records.jsonl"), "utf8")).trim().split("\n");
  assert.equal(lines.length, 2);
  const record = JSON.parse(lines[0]);
  assert.equal(record.source.url, "https://exemplo.org/1");
});
