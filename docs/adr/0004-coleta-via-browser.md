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

- só páginas públicas, sem login;
- `robots.txt` verificado antes de navegar;
- User-Agent identificável (não imita usuário comum para se esconder);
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
