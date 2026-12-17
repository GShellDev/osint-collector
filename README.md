# osint-collector

Sistema modular de coleta **OSINT** (Open Source Intelligence) de fontes
públicas — web, APIs e feeds — em TypeScript, sem framework web e sem
dependências de runtime além do Playwright (usado só pelo coletor via
browser). Cada registro coletado carrega **proveniência obrigatória**:
fonte, URL, instante da coleta, hash do conteúdo e coletor com versão.

## O que ele faz

- Coletores plugáveis com interface comum:
  - `rss` — feeds RSS 2.0 e Atom;
  - `http-json` — APIs HTTP JSON públicas, com mapeamento de campos;
  - `web-page` — metadados e texto visível de página pública (HTML cru);
  - `browser` — páginas públicas que exigem renderização JavaScript,
    via Playwright.
- Pipeline único: **coleta → normalização → armazenamento** (JSONL local,
  com deduplicação por hash).
- Salvaguardas responsáveis centralizadas: respeito a `robots.txt`, rate
  limiting por host, User-Agent identificável, timeouts, recusa de hosts
  privados e **nenhum bypass** de paywall, login, CAPTCHA ou bloqueio
  anti-bot. Chaves de API só via variáveis de ambiente.

## Instalação

Requer Node.js ≥ 20.

```bash
npm install
npm run build
# Só para o coletor via browser e os testes de integração:
npm run setup:browser   # baixa o Chromium do Playwright
```

Defina um User-Agent identificável com contato (boa prática OSINT e
exigência de muitas fontes):

```bash
cp .env.example .env   # edite OSINT_USER_AGENT; o .env nunca é versionado
export OSINT_USER_AGENT="osint-collector/0.1 (+contato: voce@exemplo.com)"
```

## Uso

```bash
# Coletores disponíveis
node dist/src/cli.js list-collectors

# Uma fonte
node dist/src/cli.js collect rss https://exemplo.org/feed.xml --name "Exemplo"
node dist/src/cli.js collect browser https://exemplo.org/pagina-js

# Várias fontes de um arquivo de configuração
node dist/src/cli.js collect --config examples/sources.example.json --out data/records.jsonl
```

A saída é um arquivo JSONL (um registro por linha) em `data/records.jsonl`
por padrão. Executar de novo não duplica registros já coletados.

## Documentação

| Documento | Conteúdo |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Módulos, pipeline, formato do registro, decisões de escala |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | Ciclo de inteligência, avaliação de fonte (Admiralty), proveniência, limites legais/éticos, OPSEC |
| [docs/COLLECTORS.md](docs/COLLECTORS.md) | Como criar um coletor novo, passo a passo |
| [docs/adr/](docs/adr/) | Registros de decisão arquitetural (ADRs) |
| `src/collectors/<nome>/README.md` | Opções e limites de cada coletor |

## Testes

```bash
npm test               # unitários do núcleo e dos coletores (fixtures, sem rede)
npm run test:integration  # Playwright Test contra fixture local (sem sites externos)
npm run typecheck
```

## Limites desta fase

- Sem banco de dados nem servidor: JSONL local é suficiente no volume
  inicial; o gatilho para evoluir está em
  [docs/adr/0002-armazenamento-jsonl.md](docs/adr/0002-armazenamento-jsonl.md).
- Sem agendamento embutido: use cron/systemd do sistema operacional
  chamando a CLI.
- Sem CI configurado: adicionar `.github/workflows` é um passo manual do
  mantenedor (ver CONTRIBUTING.md).
- Coleta apenas de fontes públicas, dentro dos termos de uso de cada
  fonte e da LGPD — ver [docs/METHODOLOGY.md](docs/METHODOLOGY.md).
