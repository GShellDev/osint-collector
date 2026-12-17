# ADR 0005 — Portas e adaptadores e ferramentas de integração

Data: 2026-12-17 · Status: aceita

## Contexto

O sistema nasceu modular (ADR 0001), mas os módulos ainda se conheciam
diretamente: o pipeline importava o armazenamento JSONL concreto, a CLI
montava as peças na mão e um sistema externo só tinha a CLI e o arquivo
JSONL como integração. O mantenedor pediu explicitamente a abordagem de
adaptadores, para facilitar a integração de outros sistemas, com
ferramentas de integração.

## Decisão

Arquitetura hexagonal explícita, sem mudar comportamento nem
salvaguardas:

- **Núcleo isolado** (`src/core/`): tipos de domínio, pipeline e três
  portas com uso real — `CollectorPort` (entrada de coleta),
  `RecordSinkPort` (saída de registros) e `HttpPort` (rede com
  salvaguardas). Nenhuma porta sem uso; CLI/API são chamadores, não porta.
- **Adaptadores nomeados** (`src/adapters/`): coletores
  (`rss`/`http-json`/`web-page`/`browser`), HTTP, armazenamento JSONL,
  saídas (memória, stdout, webhook, composto), CLI e configuração — cada
  um com README dizendo qual porta implementa.
- **Raiz de composição única** (`src/composition.ts`):
  `createCollectorSystem()` monta núcleo + adaptadores; CLI vira
  adaptador de entrada fino sobre ela.
- **Ferramentas de integração**: API programática pública tipada
  (exports no `package.json`, registro de adaptadores customizados,
  registros em memória), saída stdout JSON para pipe e webhook HTTP POST
  (timeout, segredo só via ambiente, receptor idempotente pelo `id`),
  exemplos executáveis em `examples/` e guia em `docs/INTEGRATION.md`.

## Consequências

- Sistema externo integra importando a biblioteca, recebendo webhook ou
  consumindo stdout/JSONL — sem fork e sem tocar no núcleo.
- Destino novo (banco, fila) e coletor novo são adaptadores; o núcleo e
  as salvaguardas não mudam.
- Custo: uma camada de indireção a mais para ler o código; mitigado por
  portas poucas e nomeadas pelo papel.
- Nomes antigos `Collector`/`HttpClient` seguem como apelidos de tipo.

## Gatilhos para evoluir

- **Servidor HTTP/MCP** como adaptador de entrada: quando um consumidor
  real precisar disparar/consultar coleta remotamente e não puder
  importar a biblioteca nem receber webhook.
- **Retry/fila de webhook**: quando um receptor perder entregas de forma
  recorrente.
- **Banco** como adaptador de `RecordSinkPort`: gatilhos do ADR 0002.
