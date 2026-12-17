# Coletor `rss`

Adaptador coletor `rss` — implementa a porta `CollectorPort` (`src/core/ports.ts`). Registrado em `src/adapters/collectors/index.ts`; sistemas externos registram adaptadores próprios via API (`registerCollector`), ver `docs/ADAPTERS.md`.

Coleta itens de feeds **RSS 2.0** e **Atom** públicos. É o coletor
preferido quando a fonte oferece feed: formato estruturado, feito para
consumo automatizado.

## Configuração

```json
{ "collector": "rss", "url": "https://exemplo.org/feed.xml", "sourceName": "Exemplo" }
```

Sem opções específicas. De cada item extrai título, link, data de
publicação, corpo (`content:encoded`/`content`/`description`/`summary`),
autor e GUID (nos metadados).

## Limites

Parser próprio, sem dependências: cobre feeds bem-formados comuns.
Feed exótico que quebre o parser deve virar caso de teste em
`tests/rss.test.ts` antes de qualquer troca de parser (ver
docs/ARCHITECTURE.md, evolução).
