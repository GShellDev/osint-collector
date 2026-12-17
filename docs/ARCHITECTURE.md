# Arquitetura — portas e adaptadores (hexagonal)

## Visão geral

O sistema segue a arquitetura de **portas e adaptadores**: um núcleo de
domínio isolado define interfaces (portas); tudo que toca o mundo externo
— fontes, rede, arquivos, terminal, outros sistemas — é um adaptador que
implementa uma porta. O núcleo não importa nenhum adaptador; quem liga as
peças é a raiz de composição. Decisão: ADR 0005.

```
        adaptadores de entrada                adaptadores de saída
  ┌──────────────────────────────┐      ┌───────────────────────────────┐
  │ CLI (adapters/cli)           │      │ JSONL (adapters/storage)      │
  │ API programática (index.ts)  │      │ stdout / webhook / memória    │
  │ adaptadores coletores        │      │ (adapters/output)             │
  │  rss · http-json · web-page  │      └──────────────▲────────────────┘
  │  browser · customizados      │                     │ RecordSinkPort
  └──────────────┬───────────────┘                     │
          CollectorPort        ┌───────────────────────┴────────────────┐
  ───────────────────────────► │  NÚCLEO (src/core/)                    │
                               │  tipos de domínio · portas · pipeline  │
          HttpPort             │  coleta → normalização/proveniência    │
  ◄─────────────────────────── │  → deduplicação → saída                │
  ┌────────────────────────────┴───┐  └───────────────────────────────────┘
  │ adaptador HTTP (adapters/http) │        ▲
  │ robots.txt · rate limiting ·   │        │ monta tudo
  │ timeout · User-Agent           │  composição (src/composition.ts)
  └────────────────────────────────┘
```

Um único pipeline serve todos os adaptadores. O que muda por fonte é só o
adaptador coletor; normalização, proveniência, deduplicação e
salvaguardas são do núcleo e da porta HTTP — um adaptador novo não
consegue contorná-los.

## Núcleo (`src/core/`, sem I/O concreto)

| Arquivo | Responsabilidade |
|---|---|
| `types.ts` | Tipos de domínio: `RawItem`, `NormalizedRecord`, `CollectionTarget`, `Reliability` |
| `ports.ts` | Portas: `CollectorPort`, `RecordSinkPort`, `HttpPort` (+ contexto do coletor) |
| `pipeline.ts` | Normalização com proveniência, hash, deduplicação, execução por alvo |
| `hash.ts` | SHA-256 e normalização de conteúdo |

## Portas

| Porta | Direção | Contrato |
|---|---|---|
| `CollectorPort` | entrada | `collect(target, ctx): AsyncIterable<RawItem>` — adaptador devolve itens brutos |
| `RecordSinkPort` | saída | `knownIds()` + `append(record)` — destino dos registros normalizados |
| `HttpPort` | saída | `get(url, init?)` — acesso à rede com salvaguardas, entregue aos coletores via `ctx.http` |

Só existem portas com uso real. Adaptador de entrada de comandos (CLI,
API) não é uma porta: são chamadores do sistema montado pela composição.

## Adaptadores (`src/adapters/`)

| Adaptador | Porta | Responsabilidade |
|---|---|---|
| `collectors/rss`, `http-json`, `web-page`, `browser` | `CollectorPort` | Uma fonte por diretório, com README próprio |
| `http/` | `HttpPort` | Cliente HTTP único: robots.txt, rate limiting, timeout, User-Agent, recusa de hosts privados |
| `storage/jsonl/` | `RecordSinkPort` | Arquivo JSONL local com deduplicação entre execuções |
| `output/` | `RecordSinkPort` | `MemorySink`, `StdoutSink`, `WebhookSink`, `CompositeSink` |
| `cli/` | — (entrada) | Argumentos → chamadas ao sistema; destinos `--out`/`--stdout`/`--webhook` |
| `config/` | — (entrada) | Fontes em JSON e User-Agent do ambiente |

## Composição e API pública

`src/composition.ts` é o único ponto que conhece núcleo e adaptadores
concretos: `createCollectorSystem(options)` monta registro de coletores
(embutidos + customizados), porta HTTP e destinos, e devolve
`collect`/`collectAll`/`registerCollector`/`listCollectors`.
`src/index.ts` é a superfície pública tipada (exports no `package.json`)
para outros sistemas — guia em [INTEGRATION.md](INTEGRATION.md).

## Registro normalizado

```json
{
  "id": "sha256(fonte + url + hash do conteúdo)",
  "source": { "name": "Nome da fonte", "url": "https://…" },
  "collector": { "name": "rss", "version": "0.1.0" },
  "collectedAt": "2026-12-17T15:00:00.000Z",
  "publishedAt": "2026-12-17T12:00:00.000Z",
  "title": "…",
  "content": "texto normalizado",
  "contentHash": "sha256 hex",
  "metadata": {},
  "reliability": { "source": "C", "information": 3 }
}
```

- `id` estável permite deduplicação entre execuções e no sistema receptor.
- `contentHash` detecta alteração de conteúdo na mesma URL (novo `id`,
  registro novo — o histórico fica preservado).
- `reliability` é opcional e atribuída pelo operador por fonte
  (escala Admiralty, ver METHODOLOGY.md).

## Escala e evolução

Decisões deliberadamente mínimas para o volume inicial, cada uma com seu
gatilho de evolução registrado em ADR:

- **JSONL em vez de banco** (ADR 0002): evoluir quando a leitura completa
  ficar lenta, houver consultas ad-hoc frequentes ou escrita paralela —
  entra como adaptador novo de `RecordSinkPort`, sem tocar no núcleo.
- **Sem servidor HTTP/MCP nem agendador embutido** (ADR 0005): integração
  é por API programática, stdout e webhook; agendamento é cron/systemd
  chamando a CLI. Servidor entra quando um sistema externo precisar
  disparar/consultar coleta de forma remota e contínua.
- **Parsers próprios sem dependências** (RSS/Atom, HTML): evoluir para
  bibliotecas dedicadas se fontes reais quebrarem os parsers — registrar
  em ADR com o caso concreto.
- **Playwright só no adaptador browser**, importado dinamicamente: o
  núcleo e os demais adaptadores rodam sem browsers instalados.
