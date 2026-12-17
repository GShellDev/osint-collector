import { test } from "node:test";
import assert from "node:assert/strict";
import { createCollectorSystem, MemorySink, type CollectorPort } from "../src/index.js";

/** Adaptador coletor customizado, como um sistema externo registraria. */
const fixtureCollector: CollectorPort = {
  name: "fixture",
  version: "1.0.0",
  description: "coletor customizado de teste, sem rede",
  async *collect(target) {
    yield { url: target.url, title: "Item", content: "conteúdo do sistema externo" };
  },
};

test("API programática: adaptador customizado + registros em memória", async () => {
  const sink = new MemorySink();
  const system = createCollectorSystem({ sinks: [sink], collectors: [fixtureCollector] });

  const result = await system.collect({
    collector: "fixture",
    url: "https://exemplo.org/item",
    sourceName: "Exemplo",
  });
  assert.equal(result.stored, 1);
  assert.equal(result.records[0].source.name, "Exemplo");
  assert.equal(result.records[0].collector.name, "fixture");
  assert.match(result.records[0].contentHash, /^[0-9a-f]{64}$/);
  assert.equal(sink.records.length, 1);

  // Segunda coleta deduplica pela memória do destino.
  const again = await system.collect({ collector: "fixture", url: "https://exemplo.org/item", sourceName: "Exemplo" });
  assert.deepEqual([again.stored, again.duplicates], [0, 1]);
});

test("API programática: padrão sem destino devolve registros no resultado", async () => {
  const system = createCollectorSystem({ includeBuiltinCollectors: false });
  system.registerCollector(fixtureCollector);
  assert.deepEqual(system.listCollectors().map((c) => c.name), ["fixture"]);

  const [result] = await system.collectAll([
    { collector: "fixture", url: "https://exemplo.org/a" },
  ]);
  assert.equal(result.records.length, 1);
  assert.throws(() => system.registerCollector(fixtureCollector), /já registrado/);
  assert.throws(() => system.getCollector("inexistente"), /desconhecido/);
});
