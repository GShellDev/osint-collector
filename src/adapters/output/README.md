# Adaptadores de saída

Implementam a porta **`RecordSinkPort`** (`src/core/ports.ts`): destinos
dos registros normalizados para integração com outros sistemas.

| Adaptador | Destino | Deduplicação |
|---|---|---|
| `MemorySink` (`memory.ts`) | Memória do processo (padrão da API) | Enquanto a instância viver |
| `StdoutSink` (`stdout.ts`) | stdout, um JSON por linha (pipe para outras ferramentas) | Só na execução; consumidor deduplica pelo `id` |
| `WebhookSink` (`webhook.ts`) | POST JSON por registro ao sistema receptor | Receptor deduplica pelo `id` |
| `CompositeSink` (`composite.ts`) | Vários destinos ao mesmo tempo | União dos destinos |

Webhook: timeout de 10s, segredo só via variável de ambiente
(`authEnv` recebe o *nome* da variável), falha de entrega é erro
propagado. Destino novo: implemente `RecordSinkPort` e passe em
`createCollectorSystem({ sinks: [...] })` — guia em `docs/ADAPTERS.md`
e exemplos em `docs/INTEGRATION.md`.
