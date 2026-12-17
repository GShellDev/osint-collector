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
- A API **não carrega `.env`** (isso é só da CLI, ver seção 2): defina as
  variáveis no ambiente do seu sistema ou passe `userAgent` na composição.

## 2. CLI com saída para pipe (stdout)

```bash
node dist/src/adapters/cli/main.js collect rss https://exemplo.org/feed.xml --stdout | jq .title
```

Um registro JSON por linha no stdout; relatório da execução no stderr.
Sem memória entre execuções — o consumidor deduplica pelo `id`.

A CLI carrega o `.env` do diretório de trabalho atual ao iniciar
(`cp .env.example .env`): `OSINT_USER_AGENT` e segredos referenciados
por nome (`authEnv`, `--webhook-auth-env`) podem viver só nele. Variável
já exportada no shell tem precedência sobre o `.env`; `.env` ausente não
é erro, `.env` ilegível é erro claro.

## 3. Webhook (push para o sistema receptor)

```bash
export WEBHOOK_SECRET="…"   # nunca versione o segredo
node dist/src/adapters/cli/main.js collect --config fontes.json \
  --out data/records.jsonl \
  --webhook https://receptor.exemplo.org/registros \
  --webhook-auth-env WEBHOOK_SECRET
```

POST JSON de cada registro entregue, com `Authorization: Bearer
<segredo>` quando `authEnv` é informado, timeout de 10s. O receptor deve
ser idempotente pelo `id` do registro. Falha de entrega aparece como
erro da execução (código de saída 1) — retry/fila são responsabilidade
do receptor nesta fase; executar de novo reentrega só aos destinos que
faltam (seção 5).

## 4. Arquivo JSONL (integração por arquivo)

Destino padrão da CLI (`data/records.jsonl`): um registro por linha,
deduplicado entre execuções, fácil de importar em qualquer sistema.
Formato do registro: [ARCHITECTURE.md](ARCHITECTURE.md).

## 5. Deduplicação com vários destinos (CompositeSink)

Com mais de um destino (ex.: JSONL + webhook), a deduplicação é **por
destino**, nunca pela união:

- Um registro só conta como duplicado quando **todos** os destinos já o
  conhecem. Registro que já está no JSONL de uma coleta anterior é
  entregue ao webhook adicionado depois, sem duplicar a linha no JSONL.
- Se um destino falhar, os demais ainda recebem nesta execução e o erro
  propaga agregado (nunca mascarado). O destino que falhou não é marcado
  como entregue: executar de novo reentrega só a quem falta, sem
  duplicar em quem já tem.
- Destinos sem memória (webhook/stdout) recebem o registro a cada nova
  execução/instância — o receptor/consumidor deduplica pelo `id`. Dentro
  da mesma execução, entregas bem-sucedidas são lembradas e o mesmo
  registro não é reenviado entre alvos.
- Nos contadores do resultado, `stored` inclui registros entregues a
  algum destino que ainda não os tinha; `duplicates` conta só os que
  todos já conheciam.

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
