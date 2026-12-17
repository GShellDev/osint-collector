# Coletores

## Coletores existentes

| Nome | Fonte | Módulo |
|---|---|---|
| `rss` | Feeds RSS 2.0 e Atom | `src/collectors/rss/` |
| `http-json` | APIs HTTP JSON públicas | `src/collectors/http-json/` |
| `web-page` | Página pública (HTML cru, sem JS) | `src/collectors/web-page/` |
| `browser` | Página pública renderizada com JS (Playwright) | `src/collectors/browser/` |

Cada módulo tem um `README.md` com opções (`target.options`), exemplos de
configuração e limites. Prefira sempre o coletor mais simples que resolve:
feed ou API antes de página; página antes de browser. Browser é o mais
caro e o mais frágil — use só quando o conteúdo exige JavaScript.

## Como criar um coletor novo

1. **Justifique a fonte**: qual pergunta de inteligência ela responde,
   é pública, os termos de uso permitem coleta automatizada? Registre a
   avaliação Admiralty inicial (ver METHODOLOGY.md).
2. **Crie o módulo** `src/collectors/<nome>/index.ts` implementando a
   interface `Collector` de `src/core/types.ts`:

   ```ts
   import type { Collector } from "../../core/types.js";

   export const meuCollector: Collector = {
     name: "meu-coletor",
     version: "0.1.0",
     description: "O que ele coleta, em uma frase.",
     async *collect(target, ctx) {
       const { text } = await ctx.http.get(target.url);
       yield { url: target.url, content: text, metadata: {} };
     },
   };
   ```

3. **Use só `ctx.http`** para requisições: é onde vivem robots.txt, rate
   limiting, timeout e User-Agent. Exceção única e documentada: o coletor
   `browser` (ADR 0004). Nunca faça `fetch` direto num coletor.
4. **Sem bypass**: 401/403/429 e bloqueios anti-bot são erros reportados,
   não obstáculos a contornar. Sem login, sem CAPTCHA resolvido, sem
   rotação de IP/User-Agent para fugir de limite.
5. **Segredos por ambiente**: se a fonte exige chave, receba o *nome* da
   variável em `options.authEnv` e leia `process.env[nome]` (modelo:
   coletor `http-json`). A chave nunca aparece em código, configuração
   versionada ou registro coletado.
6. **Registre** o coletor em `src/collectors/index.ts`.
7. **Documente** em `src/collectors/<nome>/README.md`: o que coleta,
   opções, exemplo de configuração, limites e termos da fonte.
8. **Teste sem rede**: extraia o parsing para uma função pura e teste com
   fixture local em `tests/` (modelo: `tests/rss.test.ts`). Coletor que
   depende de browser ganha teste de integração em `tests-integration/`
   contra fixture local, nunca contra site externo.
9. **Versione**: mudou o comportamento de extração, suba a `version` do
   coletor — ela vai gravada em cada registro e sustenta a proveniência.
