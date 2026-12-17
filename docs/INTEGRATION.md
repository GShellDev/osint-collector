# Integração com outros sistemas

Ferramentas para um sistema externo consumir a coleta sem acoplar ao
interior do projeto. Todas passam pelas portas do núcleo
(`src/core/ports.ts`); exemplos executáveis em `examples/`.

## 1. API programática (recomendada)

Superfície pública tipada em `src/index.ts` (exports no `package.json`):

```ts
import {
  createCollectorSystem,
  JsonlStore,
  WebhookSink,
  type CollectorPort,
} from "osint-collector";

const sistema = createCollectorSystem({
  userAgent: "meu-sistema/1.0 (+contato: voce@exemplo.com)",
  sinks: [
    new JsonlStore("data/records.jsonl"),
    new WebhookSink({ url: "https://receptor.exemplo.org/registros", authEnv: "WEBHOOK_SECRET" }),
  ],
  collectors: [meuColetorCustomizado], // opcional; embutidos já vêm registrados
});

const resultado = await sistema.collect({
  collector: "rss",
  url: "https://exemplo.org/feed.xml",
  sourceName: "Exemplo",
  reliability: { source: "C", information: 3 },
});
// resultado.records: registros novos normalizados, com proveniência
// resultado.collected / stored / duplicates: contadores da execução
```

- Sem `sinks`, o destino padrão é memória e os registros voltam em
  `resultado.records` — nada é gravado.
- `collectAll(alvos)` coleta em sequência e interrompe no primeiro erro;
  para erro por alvo sem interromper, chame `collect` alvo a alvo (é o
  que a CLI faz).
- `registerCollector(adaptador)` adiciona coletor customizado depois da
  criação; `listCollectors()` lista os registrados.
- Adaptadores próprios de saída/HTTP: implemente `RecordSinkPort` /
  `HttpPort` e passe em `sinks` / `http`. Guia: [ADAPTERS.md](ADAPTERS.md).
- Exemplo completo: `examples/sistema-externo.mjs` +
  `examples/coletor-customizado.mjs` (`npm run build` antes).

## 2. CLI com saída para pipe (stdout)

```bash
node dist/src/adapters/cli/main.js collect rss https://exemplo.org/feed.xml --stdout | jq .title
```

Um registro JSON por linha no stdout; relatório da execução no stderr.
Sem memória entre execuções — o consumidor deduplica pelo `id`.

## 3. Webhook (push para o sistema receptor)

```bash
export WEBHOOK_SECRET="…"   # nunca versione o segredo
node dist/src/adapters/cli/main.js collect --config fontes.json \
  --out data/records.jsonl \
  --webhook https://receptor.exemplo.org/registros \
  --webhook-auth-env WEBHOOK_SECRET
```

POST JSON de cada registro novo, com `Authorization: Bearer <segredo>`
quando `authEnv` é informado, timeout de 10s. O receptor deve ser
idempotente pelo `id` do registro. Falha de entrega aparece como erro da
execução (código de saída 1) — retry/fila são responsabilidade do
receptor nesta fase.

## 4. Arquivo JSONL (integração por arquivo)

Destino padrão da CLI (`data/records.jsonl`): um registro por linha,
deduplicado entre execuções, fácil de importar em qualquer sistema.
Formato do registro: [ARCHITECTURE.md](ARCHITECTURE.md).

## O que não existe (ainda)

- **Servidor HTTP/MCP**: nenhum sistema externo demonstrou precisar
  disparar ou consultar coleta remotamente de forma contínua. Gatilho
  para criar: um consumidor real que não possa importar a biblioteca nem
  receber webhook — aí entra como adaptador de entrada novo, sem tocar
  no núcleo (ADR 0005).
- **Agendamento embutido**: use cron/systemd chamando a CLI ou a API.
- **Retry/fila de entrega**: idempotência pelo `id` + erro visível
  bastam no volume atual; fila entra com o primeiro receptor que perder
  entregas de forma recorrente.
