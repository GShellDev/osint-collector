# Como contribuir

Projeto pessoal, em português. Antes de mexer, leia
[docs/METHODOLOGY.md](docs/METHODOLOGY.md) (método e limites) e
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Fluxo

1. Mudança pequena e focada; coletor novo segue
   [docs/COLLECTORS.md](docs/COLLECTORS.md) passo a passo.
2. Decisão arquitetural nova ou alterada ganha ADR em `docs/adr/`
   (numeração sequencial, contexto → decisão → consequências).
3. Testes sem rede externa: unitários com fixtures em `tests/`,
   integração de browser contra fixture local em `tests-integration/`.
4. Antes de enviar: `npm run typecheck && npm test` (e
   `npm run test:integration` se tocou no coletor browser).

## Regras que não se negociam

- Nenhum bypass de paywall, login, CAPTCHA ou bloqueio anti-bot.
- Nenhum segredo no repositório: chaves só via variáveis de ambiente;
  `.env` fora do Git (só `.env.example` é versionado).
- Nenhum dado coletado (`data/`) no Git.
- Coletor novo documentado (README do módulo) e testado.

## CI

Ainda não há CI configurado. Para ativar: criar `.github/workflows/ci.yml`
rodando `npm ci`, `npm run typecheck` e `npm test` em push/PR (o teste de
integração exige `npx playwright install --with-deps chromium` no runner).
