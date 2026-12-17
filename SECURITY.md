# Segurança

## Escopo e uso responsável

Este sistema coleta apenas **fontes públicas**, respeitando `robots.txt`,
termos de uso das fontes e a LGPD. Ele não contorna paywall, login,
CAPTCHA ou bloqueios anti-bot, não coleta dados pessoais sensíveis e não
foi feito para vigiar indivíduos. Detalhes em
[docs/METHODOLOGY.md](docs/METHODOLOGY.md) e
[docs/adr/0003-salvaguardas-de-coleta.md](docs/adr/0003-salvaguardas-de-coleta.md).

## Segredos

- Chaves de API vivem só em variáveis de ambiente, referenciadas por nome
  (`options.authEnv`). Nunca em código, configuração versionada ou
  registros coletados.
- `.env` está fora do Git; só `.env.example` (sem valores reais) é
  versionado. Se uma chave vazar para o histórico, revogue-a na fonte —
  apagar o commit não basta.

## Reportar problema

Encontrou uma falha de segurança ou uma fonte sendo coletada fora dos
termos dela? Abra uma issue neste repositório descrevendo o caso (sem
incluir segredos nem dados pessoais) ou contate o mantenedor pelo canal
indicado no User-Agent de coleta. Operadores de fontes coletadas podem
pedir a interrupção da coleta pelo mesmo canal.
