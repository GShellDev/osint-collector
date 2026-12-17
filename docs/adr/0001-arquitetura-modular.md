# ADR 0001 — Arquitetura modular com coletores plugáveis

Data: 2026-12-17 · Status: aceita

## Contexto

Fontes OSINT são heterogêneas (feeds, APIs, páginas, páginas com JS) e
mudam com frequência. Um sistema monolítico por fonte duplicaria
normalização, proveniência e salvaguardas — e cada cópia é um lugar onde
uma salvaguarda pode faltar.

## Decisão

Núcleo único (tipos, cliente HTTP com salvaguardas, pipeline de
normalização/proveniência/deduplicação, armazenamento) e coletores
plugáveis atrás de uma interface comum (`Collector`), um diretório por
coletor com README próprio, registrados num mapa central.

## Consequências

- Coletor novo é aditivo: não toca no núcleo nem nos demais coletores.
- Proveniência e salvaguardas não podem ser esquecidas por um coletor.
- O contrato (`RawItem`) é o limite da flexibilidade: fonte que não cabe
  nele exige discutir o contrato, não furar a arquitetura.
