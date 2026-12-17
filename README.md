# osint-collector

Sistema de coleta **OSINT** (Open Source Intelligence) de fontes públicas
— web, APIs e feeds — em TypeScript, em arquitetura de **portas e
adaptadores** (hexagonal), sem framework web e sem dependências de
runtime além do Playwright (usado só pelo adaptador via browser). Cada
registro coletado carrega **proveniência obrigatória**: fonte, URL,
instante da coleta, hash do conteúdo e coletor com versão.

## Arquitetura em uma imagem

```
  entrada: CLI · API programática · adaptadores coletores
             (rss · http-json · web-page · browser · customizados)
                              │ CollectorPort
                              ▼
                    ┌───────────────────┐     HttpPort     ┌────────────────┐
                    │  NÚCLEO           │ ───────────────► │ adaptador HTTP │
                    │  pipeline: coleta │                  │ robots.txt ·   │
                    │  → normalização/  │                  │ rate limiting ·│
                    │  proveniência →   │                  │ timeout · UA   │
                    │  deduplicação     │                  └────────────────┘
                    └─────────┬─────────┘
                              │ RecordSinkPort
                              ▼
  saída: JSONL · stdout (pipe) · webhook · memória · customizada
         (montado tudo pela composição: src/composition.ts)
```

Detalhes: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · decisão:
[ADR 0005](docs/adr/0005-portas-e-adaptadores.md).

## O que ele faz

- Adaptadores coletores plugáveis atrás da porta `CollectorPort`:
  `rss` (feeds RSS 2.0/Atom), `http-json` (APIs JSON com mapeamento de
  campos), `web-page` (metadados e texto de página pública) e `browser`
  (páginas com JavaScript, via Playwright) — e os seus, registrados pela
  API.
- Pipeline único no núcleo: **coleta → normalização → saída**, com
  deduplicação por hash e proveniência que nenhum adaptador contorna.
- Salvaguardas responsáveis centralizadas na porta HTTP: respeito a
  `robots.txt`, rate limiting por host, User-Agent identificável,
  timeouts, recusa de hosts privados/locais (inclusive em
  redirecionamentos e sub-requisições do browser), teto de tamanho da
  resposta e **nenhum bypass** de paywall, login, CAPTCHA ou bloqueio
  anti-bot. Chaves só via variáveis de ambiente. Limite conhecido: DNS
  rebinding não é detectado — ver ADR 0003.
- **Ferramentas de integração** para outros sistemas: API programática
  tipada, saída stdout JSON para pipe, webhook HTTP POST e arquivo JSONL
  — ver [docs/INTEGRATION.md](docs/INTEGRATION.md).

## Instalação

Requer Node.js ≥ 20.12 (a CLI usa `process.loadEnvFile()` para o `.env`).

```bash
npm install
npm run build
# Só para o adaptador via browser e os testes de integração:
npm run setup:browser   # baixa o Chromium do Playwright
```

Defina um User-Agent identificável com contato (boa prática OSINT e
exigência de muitas fontes):

```bash
cp .env.example .env   # edite OSINT_USER_AGENT; o .env nunca é versionado
```

A CLI carrega o `.env` do diretório atual ao iniciar — inclusive
segredos referenciados por nome (`authEnv`, `--webhook-auth-env`).
Variável já exportada no shell tem precedência sobre o `.env`
(`export OSINT_USER_AGENT="…"` continua valendo e vence o arquivo). A
API programática não carrega `.env`: passe `userAgent` na composição ou
defina as variáveis no ambiente do sistema integrador.

## Uso — CLI

```bash
# Adaptadores coletores disponíveis
node dist/src/adapters/cli/main.js list-collectors

# Uma fonte (saída padrão: data/records.jsonl)
node dist/src/adapters/cli/main.js collect rss https://exemplo.org/feed.xml --name "Exemplo"
node dist/src/adapters/cli/main.js collect browser https://exemplo.org/pagina-js

# Várias fontes de um arquivo de configuração
node dist/src/adapters/cli/main.js collect --config examples/sources.example.json --out data/records.jsonl

# Integração: pipe para outra ferramenta ou push via webhook (combináveis)
node dist/src/adapters/cli/main.js collect rss https://exemplo.org/feed.xml --stdout | jq .title
node dist/src/adapters/cli/main.js collect --config fontes.json \
  --webhook https://receptor.exemplo.org/registros --webhook-auth-env WEBHOOK_SECRET
```

Executar de novo não duplica registros em destinos com memória
(JSONL/memória). Com vários destinos, a deduplicação é por destino:
registro que já está no JSONL é entregue ao webhook adicionado depois, e
falha num destino permite reentrega só a quem falta, sem duplicar nos
demais. stdout e webhook, sem memória, recebem a cada execução e
deduplicam pelo `id` no consumidor — ver
[docs/INTEGRATION.md](docs/INTEGRATION.md) §5.

## Uso — API programática

```ts
import { createCollectorSystem } from "osint-collector";

const sistema = createCollectorSystem({
  userAgent: "meu-sistema/1.0 (+contato: voce@exemplo.com)",
});
const { records } = await sistema.collect({
  collector: "rss",
  url: "https://exemplo.org/feed.xml",
});
```

Exemplo completo com adaptador customizado: `examples/sistema-externo.mjs`
(rode após `npm run build`). Guia: [docs/INTEGRATION.md](docs/INTEGRATION.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Portas, adaptadores, pipeline, formato do registro, evolução |
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | API programática, stdout, webhook, JSONL |
| [docs/ADAPTERS.md](docs/ADAPTERS.md) | Como criar adaptador coletor, de saída ou HTTP |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | Ciclo de inteligência, avaliação de fonte (Admiralty), proveniência, limites legais/éticos, OPSEC |
| [docs/adr/](docs/adr/) | Registros de decisão arquitetural (ADRs) |
| `src/adapters/**/README.md` | Porta implementada, opções e limites de cada adaptador |

## Testes

```bash
npm test                  # unitários: núcleo, adaptadores, API (fixtures, sem rede)
npm run test:integration  # Playwright Test contra fixture local (sem sites externos)
npm run typecheck
```

## Limites desta fase

- Sem banco de dados nem servidor: JSONL local é suficiente no volume
  inicial; gatilhos de evolução nos ADRs 0002 e 0005 (banco e servidor
  entram como adaptadores novos, sem tocar no núcleo).
- Sem agendamento embutido: use cron/systemd chamando a CLI ou a API.
- Sem CI configurado: adicionar `.github/workflows` é um passo manual do
  mantenedor (ver CONTRIBUTING.md).
- Coleta apenas de fontes públicas, dentro dos termos de uso de cada
  fonte e da LGPD — ver [docs/METHODOLOGY.md](docs/METHODOLOGY.md).
