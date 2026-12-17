# osint-collector

Sistema modular de coleta OSINT de fontes públicas, com arquitetura de portas e adaptadores.

## Estado

Esta branch contém somente a estrutura inicial de pastas. A implementação entra pelo ciclo `feat/* -> development -> main`, em etapas revisáveis por pull request.

## Estrutura prevista

- `src/core/` — domínio, portas e pipeline, sem I/O concreto.
- `src/adapters/` — coletores, HTTP, armazenamento, saídas, configuração e CLI.
- `docs/` — arquitetura, metodologia, integração e ADRs.
- `examples/` — exemplos de integração.
- `tests/` e `tests-integration/` — testes unitários e de integração.
