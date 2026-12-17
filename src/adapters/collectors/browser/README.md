# Coletor `browser`

Adaptador coletor `browser` — implementa a porta `CollectorPort` (`src/core/ports.ts`). Registrado em `src/adapters/collectors/index.ts`; sistemas externos registram adaptadores próprios via API (`registerCollector`), ver `docs/ADAPTERS.md`.

Coleta páginas públicas que exigem **renderização JavaScript**, usando
Playwright (Chromium headless). Extrai título, texto visível, links e
metadados no mesmo formato normalizado dos demais coletores.

Use só quando feed, API e página crua não resolverem — é o coletor mais
caro e frágil. Decisão e limites: `docs/adr/0004-coleta-via-browser.md`.

## Instalação

```bash
npm install
npm run setup:browser   # baixa o Chromium do Playwright (uma vez)
```

## Opções (`target.options`)

| Opção | Descrição |
|---|---|
| `waitForSelector` | Seletor CSS a aguardar após o carregamento. |
| `delayMs` | Espera adicional antes de extrair (rate limiting entre páginas). |
| `screenshotPath` | Salva screenshot de evidência neste caminho. Opcional, desligado por padrão. |
| `maxLinks` | Máximo de links nos metadados (padrão 100). |
| `headless` | Padrão `true`; `false` só para depuração local. |

```json
{
  "collector": "browser",
  "url": "https://exemplo.org/pagina-js",
  "options": { "waitForSelector": "main article", "delayMs": 2000 }
}
```

## Salvaguardas e limites

- Só páginas públicas, **sem login**.
- `robots.txt` verificado antes de navegar; User-Agent identificável.
- CAPTCHA, paywall ou bloqueio anti-bot **encerram a coleta** com erro
  registrado. Sem stealth, sem resolução de CAPTCHA, sem rotação de
  fingerprint/IP: fonte que bloqueia automação fica fora do escopo.
- Timeouts de 15s; screenshot/trace só como evidência opcional.

## Testes de integração

```bash
npm run setup:browser
npm run test:integration
```

Os testes (Playwright Test, `tests-integration/`) rodam contra uma
página-fixture servida localmente que injeta conteúdo via JavaScript —
nenhum site externo é acessado.
