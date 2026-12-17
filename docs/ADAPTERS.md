# Adaptadores — guia

O sistema é hexagonal: o núcleo define portas (`src/core/ports.ts`) e os
adaptadores as implementam. Este guia cobre os três tipos de adaptador
que um sistema externo ou um contribuidor pode criar. Visão geral em
[ARCHITECTURE.md](ARCHITECTURE.md); consumo por outros sistemas em
[INTEGRATION.md](INTEGRATION.md).

## Adaptadores existentes

| Porta | Adaptadores embutidos |
|---|---|
| `CollectorPort` (coleta) | `rss`, `http-json`, `web-page`, `browser` — `src/adapters/collectors/<nome>/`, README em cada um |
| `RecordSinkPort` (saída) | JSONL (`src/adapters/storage/jsonl/`), memória, stdout, webhook e composto (`src/adapters/output/`) |
| `HttpPort` (rede) | Cliente com salvaguardas (`src/adapters/http/`) |

Prefira sempre o coletor mais simples que resolve: feed ou API antes de
página; página antes de browser. Browser é o mais caro e o mais frágil —
use só quando o conteúdo exige JavaScript.

## Criar um adaptador coletor

1. **Justifique a fonte**: qual pergunta de inteligência ela responde,
   é pública, os termos de uso permitem coleta automatizada? Registre a
   avaliação Admiralty inicial (ver METHODOLOGY.md).
2. **Implemente `CollectorPort`**:

   ```ts
   import type { CollectorPort } from "osint-collector";

   export const meuColetor: CollectorPort = {
     name: "meu-coletor",
     version: "1.0.0",
     description: "O que ele coleta, em uma frase.",
     async *collect(target, ctx) {
       const { text } = await ctx.http.get(target.url);
       yield { url: target.url, content: text, metadata: {} };
     },
   };
   ```

   Dentro deste repositório, o import é
   `from "../../../core/ports.js"` e o módulo fica em
   `src/adapters/collectors/<nome>/index.ts` (+ `README.md`).
3. **Use só `ctx.http`** para requisições: é onde vivem robots.txt, rate
   limiting, timeout e User-Agent. Exceção única e documentada: o
   adaptador `browser` (ADR 0004). Nunca faça `fetch` direto num coletor.
4. **Sem bypass**: 401/403/429 e bloqueios anti-bot são erros reportados,
   não obstáculos a contornar. Sem login, sem CAPTCHA resolvido, sem
   rotação de IP/User-Agent para fugir de limite.
5. **Segredos por ambiente**: se a fonte exige chave, receba o *nome* da
   variável em `options.authEnv` e leia `process.env[nome]` (modelo:
   adaptador `http-json`). A chave nunca aparece em código, configuração
   versionada ou registro coletado.
6. **Registre**: sistema externo usa
   `createCollectorSystem({ collectors: [meuColetor] })` ou
   `system.registerCollector(meuColetor)`; adaptador embutido entra em
   `src/adapters/collectors/index.ts`. Nome duplicado é erro.
7. **Documente** opções, exemplo de configuração, limites e termos da
   fonte (README do módulo, se embutido).
8. **Teste sem rede**: extraia o parsing para função pura e teste com
   fixture local em `tests/` (modelo: `tests/rss.test.ts`). Adaptador que
   depende de browser ganha teste de integração em `tests-integration/`
   contra fixture local, nunca contra site externo.
9. **Versione**: mudou o comportamento de extração, suba a `version` —
   ela vai gravada em cada registro e sustenta a proveniência.

Exemplo completo e executável: `examples/coletor-customizado.mjs`.

## Criar um adaptador de saída/armazenamento

Implemente `RecordSinkPort` (`knownIds()` + `append(record)`) e passe em
`createCollectorSystem({ sinks: [meuDestino] })`. Regras:

- `append` deve ser **idempotente pelo `id`** do registro (o mesmo
  registro pode ser entregue de novo se outro destino do composto falhar).
- `knownIds()` devolve os `id`s que **este destino** já tem, para
  deduplicação por destino entre execuções (o composto usa a interseção
  e entrega a quem ainda não conhece o registro — `docs/INTEGRATION.md`
  §5); destino sem memória devolve conjunto vazio, recebe a cada
  execução e o receptor deduplica pelo `id` (modelo: `WebhookSink`).
- Falha de entrega é erro propagado, nunca silenciosa. Segredo só via
  variável de ambiente, referenciada pelo nome.

## Substituir o adaptador HTTP

Implemente `HttpPort` e passe em `createCollectorSystem({ http })` —
ex.: proxy corporativo ou cache. A substituição **mantém as
salvaguardas**: robots.txt, rate limiting, timeout, User-Agent
identificável, recusa de hosts privados/locais também em
redirecionamentos, teto de tamanho da resposta e nenhum bypass
(ADR 0003). A validação de host público é exportada
(`assertPublicHttpUrl`/`isPrivateOrReservedHost`) para reuso. Se a sua
implementação relaxa alguma, isso é uma decisão nova e exige ADR.
