#!/usr/bin/env node
/**
 * Adaptador de entrada CLI: traduz argumentos em chamadas ao sistema
 * montado pela composição (src/composition.ts). Nenhuma regra de coleta
 * vive aqui — só parsing, destinos escolhidos e relatório da execução.
 */
import type { CollectionTarget } from "../../core/types.js";
import type { RecordSinkPort } from "../../core/ports.js";
import { createCollectorSystem } from "../../composition.js";
import { loadSources } from "../config/sources.js";
import { loadDotEnv } from "../config/env.js";
import { JsonlStore } from "../storage/jsonl/index.js";
import { StdoutSink } from "../output/stdout.js";
import { WebhookSink } from "../output/webhook.js";

const HELP = `osint-collector — coleta modular de fontes públicas (OSINT)

Uso:
  osint-collector list-collectors
  osint-collector collect <coletor> <url> [--out <arquivo.jsonl>] [--name <fonte>]
  osint-collector collect --config <fontes.json> [--out <arquivo.jsonl>]

Destinos (combináveis; padrão: --out data/records.jsonl):
  --out <arquivo>          Arquivo JSONL de saída
  --stdout                 Registros JSON (um por linha) no stdout; relatório no stderr
  --webhook <url>          POST JSON de cada registro para o sistema receptor
  --webhook-auth-env <VAR> Nome da variável de ambiente com o segredo do webhook

Outras opções:
  --name <fonte>     Nome legível da fonte (padrão: hostname da URL)
  --config <arquivo> JSON com { "sources": [...] } (ver examples/)

Ambiente:
  OSINT_USER_AGENT   User-Agent identificável com contato (recomendado)
  .env               Carregado do diretório atual ao iniciar (cp .env.example .env);
                     variável já exportada no shell tem precedência sobre o .env

Salvaguardas: respeita robots.txt, rate limiting por host, timeout de 15s,
sem bypass de paywall/login/CAPTCHA. Ver docs/METHODOLOGY.md.`;

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index !== -1 ? args[index + 1] : undefined;
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;

  if (!command || command === "--help" || command === "-h") {
    console.log(HELP);
    return 0;
  }

  if (command === "list-collectors") {
    for (const c of createCollectorSystem().listCollectors()) {
      console.log(`${c.name} v${c.version} — ${c.description}`);
    }
    return 0;
  }

  if (command === "collect") {
    const configPath = flag(rest, "--config");
    let targets: CollectionTarget[];
    if (configPath) {
      targets = await loadSources(configPath);
    } else {
      const [collector, url] = rest.filter((a) => !a.startsWith("--"));
      if (!collector || !url) {
        console.error("Uso: osint-collector collect <coletor> <url> [--out arquivo] [--name fonte]");
        return 2;
      }
      const name = flag(rest, "--name");
      targets = [{ collector, url, ...(name ? { sourceName: name } : {}) }];
    }

    const out = flag(rest, "--out");
    const webhookUrl = flag(rest, "--webhook");
    const toStdout = rest.includes("--stdout");
    const sinks: RecordSinkPort[] = [];
    if (out) sinks.push(new JsonlStore(out));
    if (toStdout) sinks.push(new StdoutSink());
    if (webhookUrl) {
      const authEnv = flag(rest, "--webhook-auth-env");
      sinks.push(new WebhookSink({ url: webhookUrl, ...(authEnv ? { authEnv } : {}) }));
    }
    const jsonlOut = out ?? (sinks.length === 0 ? "data/records.jsonl" : undefined);
    if (sinks.length === 0) sinks.push(new JsonlStore(jsonlOut as string));

    const system = createCollectorSystem({ sinks });
    // Com registros no stdout, o relatório vai para o stderr para não
    // contaminar o fluxo JSON consumido por outra ferramenta.
    const log = toStdout ? console.error : console.log;
    let failures = 0;

    for (const target of targets) {
      try {
        const result = await system.collect(target);
        log(
          `[ok] ${target.collector} ${target.url}: ${result.collected} coletados, ` +
            `${result.stored} novos, ${result.duplicates} duplicados`,
        );
      } catch (error) {
        failures++;
        console.error(`[erro] ${target.collector} ${target.url}: ${(error as Error).message}`);
      }
    }
    if (jsonlOut) log(`Registros em ${jsonlOut}`);
    return failures > 0 ? 1 : 0;
  }

  console.error(`Comando desconhecido: ${command}\n\n${HELP}`);
  return 2;
}

// .env do diretório atual antes de qualquer leitura de ambiente
// (OSINT_USER_AGENT, segredos referenciados por nome). Shell exportado vence.
try {
  loadDotEnv();
} catch (error) {
  console.error(`[erro] ${(error as Error).message}`);
  process.exit(1);
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
