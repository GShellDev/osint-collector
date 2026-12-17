# Arquitetura

## Visão geral

```
fontes.json ──► CLI ──► pipeline ──► coletor plugável ──► fonte pública
                          │  coleta → normalização → armazenamento
                          ▼
                    data/records.jsonl (deduplicado por hash)
```

Um único pipeline serve todos os coletores. O que muda por fonte é só o
coletor; normalização, proveniência, deduplicação e armazenamento são do
núcleo e não podem ser contornados por um coletor novo.

## Módulos

| Módulo | Responsabilidade |
|---|---|
| `src/core/types.ts` | Tipos centrais: `Collector`, `RawItem`, `NormalizedRecord`, `CollectionTarget`, `Reliability` |
| `src/core/http.ts` | Cliente HTTP único: robots.txt, rate limiting por host, timeout, User-Agent, recusa de hosts privados |
| `src/core/robots.ts` | Parser mínimo de `robots.txt` (RFC 9309) |
| `src/core/pipeline.ts` | Normalização com proveniência, hash, deduplicação, execução por alvo |
| `src/core/hash.ts` | SHA-256 e normalização de conteúdo |
| `src/collectors/` | Um diretório por coletor (`index.ts` + `README.md`), registrados em `src/collectors/index.ts` |
| `src/storage/jsonl.ts` | Armazenamento local JSONL |
| `src/config.ts` | Leitura da configuração de fontes e do User-Agent |
| `src/cli.ts` | Interface de linha de comando |

## Contrato do coletor

```ts
interface Collector {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  collect(target: CollectionTarget, ctx: CollectorContext): AsyncIterable<RawItem>;
}
```

O coletor devolve itens brutos (`url`, `title?`, `publishedAt?`, `content`,
`metadata?`). O núcleo anexa a proveniência. Requisições HTTP só pelo
`ctx.http` — é onde vivem as salvaguardas. O coletor `browser` é a única
exceção parcial: navega com Playwright, mas verifica `robots.txt` pelo
`ctx.http` antes e aplica as mesmas regras (ver ADR 0004).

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

- `id` estável permite deduplicação entre execuções sem banco de dados.
- `contentHash` detecta alteração de conteúdo na mesma URL (novo `id`,
  registro novo — o histórico fica preservado no JSONL).
- `reliability` é opcional e atribuída pelo operador por fonte
  (escala Admiralty, ver METHODOLOGY.md).

## Escala e evolução

Decisões deliberadamente mínimas para o volume inicial, cada uma com seu
gatilho de evolução registrado em ADR:

- **JSONL em vez de banco** (ADR 0002): evoluir quando a leitura completa
  ficar lenta, houver consultas ad-hoc frequentes ou escrita paralela.
- **Sem servidor/agendador**: a CLI é chamada por cron/systemd. Evoluir
  quando houver necessidade de fila, retry gerenciado ou interface web.
- **Parsers próprios sem dependências** (RSS/Atom, HTML): evoluir para
  bibliotecas dedicadas se fontes reais quebrarem os parsers — registrar
  em ADR com o caso concreto.
- **Playwright só no coletor browser**, importado dinamicamente: o núcleo
  roda sem browsers instalados.
