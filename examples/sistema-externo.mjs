/**
 * Exemplo de integração: um sistema externo mínimo consumindo a API
 * programática do osint-collector.
 *
 * Pré-requisito: npm run build (o exemplo importa de dist/).
 * Num sistema externo, o import seria: from "osint-collector"
 *
 * Rode: node examples/sistema-externo.mjs
 */
import { createCollectorSystem, MemorySink } from "../dist/src/index.js";
import { coletorExemplo } from "./coletor-customizado.mjs";

// 1. Monta o sistema com destino em memória e o adaptador customizado
//    registrado ao lado dos embutidos (rss, http-json, web-page, browser).
const memoria = new MemorySink();
const sistema = createCollectorSystem({
  userAgent: "sistema-externo/1.0 (+contato: voce@exemplo.com)",
  sinks: [memoria],
  collectors: [coletorExemplo],
});

console.log(
  "Adaptadores disponíveis:",
  sistema.listCollectors().map((c) => c.name).join(", "),
);

// 2. Coleta: o núcleo normaliza, anexa proveniência e deduplica;
//    o sistema externo recebe os registros novos em memória.
const resultado = await sistema.collect({
  collector: "exemplo-customizado",
  url: "https://exemplo.org/item",
  sourceName: "Exemplo",
});

console.log(
  `Coletados: ${resultado.collected}, novos: ${resultado.stored}, ` +
    `duplicados: ${resultado.duplicates}`,
);
for (const registro of resultado.records) {
  console.log(JSON.stringify(registro, null, 2));
}

// 3. Para entregar a outro sistema, troque/combine destinos:
//    sinks: [new JsonlStore("data/records.jsonl"), new WebhookSink({ url, authEnv })]
//    Ver docs/INTEGRATION.md.
