# Adaptadores de saída

Implementam a porta **`RecordSinkPort`** (`src/core/ports.ts`): destinos
dos registros normalizados para integração com outros sistemas.

| Adaptador | Destino | Deduplicação |
|---|---|---|
| `MemorySink` (`memory.ts`) | Memória do processo (padrão da API) | Enquanto a instância viver |
| `StdoutSink` (`stdout.ts`) | stdout, um JSON por linha (pipe para outras ferramentas) | Só na execução; consumidor deduplica pelo `id` |
| `WebhookSink` (`webhook.ts`) | POST JSON por registro ao sistema receptor | Receptor deduplica pelo `id` |
| `CompositeSink` (`composite.ts`) | Vários destinos ao mesmo tempo | Por destino (ver abaixo) |

`CompositeSink` deduplica **por destino**: `knownIds()` é a interseção
(registro só é duplicado quando todos já o têm) e `append` entrega a
cada destino que ainda não conhece o id, sem duplicar nos que já têm.
Falha num destino não mascara nem bloqueia os demais: o erro propaga
agregado e executar de novo reentrega só a quem falta. Destinos sem
memória (stdout/webhook) recebem a cada nova execução; o receptor
deduplica pelo `id`. Semântica completa em `docs/INTEGRATION.md` §5.

Webhook: timeout de 10s, segredo só via variável de ambiente
(`authEnv` recebe o *nome* da variável), falha de entrega é erro
propagado. Destino novo: implemente `RecordSinkPort` e passe em
`createCollectorSystem({ sinks: [...] })` — guia em `docs/ADAPTERS.md`
e exemplos em `docs/INTEGRATION.md`.
