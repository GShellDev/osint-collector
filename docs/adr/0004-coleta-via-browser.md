# ADR 0004 — Coleta via browser com Playwright e seus limites

Data: 2026-12-17 · Status: aceita

## Contexto

Parte das fontes públicas só expõe conteúdo após renderização JavaScript.
O coletor `web-page` (HTML cru) não alcança esse conteúdo. Ferramentas de
automação de browser são também a base dos testes de integração web;
Playwright é o padrão atual dessa categoria e já faz parte da stack do
mantenedor.

## Decisão

Coletor `browser` baseado em Playwright (Chromium headless), importado
dinamicamente para o núcleo rodar sem browsers instalados. Extrai título,
texto visível, links e metadados no mesmo formato normalizado dos demais
coletores. Testes de integração com Playwright Test contra fixtures
locais, sem depender de sites externos.

Limites que acompanham a decisão:

- só páginas públicas, sem login; **host privado/local recusado antes de
  abrir o browser**, com a mesma validação compartilhada do adaptador
  HTTP (`src/adapters/http/public-host.ts`, ADR 0003) — a exceção do
  browser é só sobre *como* navega, não sobre *para onde* pode ir;
- **redirecionamentos e sub-requisições interceptados** (CDP
  `Fetch.requestPaused`, que pausa cada salto de redirect e cada
  sub-recurso antes de sair para a rede; `page.route` não intercepta o
  salto de um redirect — verificado em teste de integração):
  requisição a host privado/local é abortada e registrada nos metadados
  (`blockedPrivateRequests`), para uma página pública não embutir
  chamadas a serviços locais. Service workers bloqueados no contexto;
- `robots.txt` verificado antes de navegar;
- User-Agent identificável (não imita usuário comum para se esconder),
  vindo do **contexto/composição** (`ctx.userAgent`, o mesmo da porta
  HTTP) — o módulo não lê `process.env` direto, para a identificação não
  divergir entre coletores da mesma execução;
- bloqueio anti-bot/CAPTCHA/paywall encerra a coleta com erro registrado
  — **sem técnicas de evasão** (sem stealth, sem resolução de CAPTCHA,
  sem rotação de fingerprint/IP);
- delays configuráveis entre páginas; timeouts fixos;
- screenshot/trace apenas como evidência opcional, desligados por padrão;
- preferir feed/API/página crua sempre que resolverem: browser é o
  último recurso, pelo custo e pela fragilidade.

## Consequências

- Fontes que bloqueiam automação ficam fora do escopo, por desenho.
- Dependência adicional (Playwright + download do Chromium) isolada neste
  módulo; quem não usa o coletor não paga o custo.
- Manutenção maior: mudanças de layout da fonte quebram extrações —
  mitigado por extração genérica (texto/links/metadados), sem seletores
  específicos por padrão.

## Atualização 2026-12-17 — guarda de host, interceptação e fixture local

Auditoria encontrou o coletor navegando para hosts privados sem a
salvaguarda da porta HTTP (inclusive pulando o `robots.txt` para
`localhost`), sem filtrar sub-requisições e lendo o User-Agent de
`process.env`. Correções: os limites acima (validação compartilhada,
interceptação CDP, UA do contexto). Fixtures locais de teste só atrás da
opção explícita e insegura `allowPrivateHosts` (`target.options`), que
permite o host:porta exato do alvo e seus sub-recursos — sub-requisições
a **outros** hosts privados continuam abortadas mesmo com ela ligada.
Fora de produção: nunca ligar em configuração de fontes reais.

Limite restante, igual ao do adaptador HTTP: DNS rebinding (hostname
público resolvendo para IP privado) não é detectado — ver ADR 0003,
seção "Limite restante".
