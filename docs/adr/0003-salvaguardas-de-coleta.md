# ADR 0003 — Salvaguardas responsáveis de coleta

Data: 2026-12-17 · Status: aceita

## Contexto

Coleta automatizada de fontes públicas tem limites técnicos, legais e
éticos: robots.txt, termos de uso, LGPD, carga sobre a fonte e barreiras
de acesso (paywall, login, CAPTCHA, anti-bot).

## Decisão

Salvaguardas centralizadas no cliente HTTP do núcleo, válidas para todos
os coletores:

- respeito a `robots.txt` antes de coletar;
- rate limiting por host (intervalo mínimo entre requisições);
- User-Agent identificável e configurável, com contato;
- timeout por requisição;
- apenas http/https e hosts públicos (recusa de localhost/rede privada);
- 401/403/429 são erros reportados — **sem bypass** de paywall, login,
  CAPTCHA ou bloqueio anti-bot, sem rotação de identidade para fugir de
  limites;
- chaves de API só via variáveis de ambiente, referenciadas por nome;
- sem coleta de dados pessoais sensíveis; minimização de dados pessoais.

## Consequências

- Algumas fontes ficam fora do alcance por desenho — isso é o limite
  funcionando, não um defeito.
- A coleta é defensável perante a fonte: identificável, moderada e
  interrompível a pedido do operador da fonte.
