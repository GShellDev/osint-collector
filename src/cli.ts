#!/usr/bin/env node
import { collectors, getCollector } from "./collectors/index.js";
import { createHttpClient } from "./core/http.js";
import { runTarget } from "./core/pipeline.js";
import type { CollectionTarget } from "./core/types.js";
import { loadSources, userAgentFromEnv } from "./config.js";
import { JsonlStore } from "./storage/jsonl.js";

const HELP = `osint-collector — coleta modular de fontes públicas (OSINT)

Uso:
  osint-collector list-collectors
  osint-collector collect <coletor> <url> [--out <arquivo.jsonl>] [--name <fonte>]
  osint-collector collect --config <fontes.json> [--out <arquivo.jsonl>]

Opções:
  --out <arquivo>    Arquivo JSONL de saída (padrão: data/records.jsonl)
  --name <fonte>     Nome legível da fonte (padrão: hostname da URL)
  --config <arquivo> JSON com { "sources": [...] } (ver examples/)

Ambiente:
  OSINT_USER_AGENT   User-Agent identificável com contato (recomendado)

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
    for (const c of collectors.values()) {
      console.log(`${c.name} v${c.version} — ${c.description}`);
    }
    return 0;
  }

  if (command === "collect") {
    const out = flag(rest, "--out") ?? "data/records.jsonl";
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

    const ctx = { http: createHttpClient({ userAgent: userAgentFromEnv() }) };
    const store = new JsonlStore(out);
    let failures = 0;

    for (const target of targets) {
      try {
        const result = await runTarget(target, getCollector(target.collector), ctx, store);
        console.log(
          `[ok] ${target.collector} ${target.url}: ${result.collected} coletados, ` +
            `${result.stored} novos, ${result.duplicates} duplicados`,
        );
      } catch (error) {
        failures++;
        console.error(`[erro] ${target.collector} ${target.url}: ${(error as Error).message}`);
      }
    }
    console.log(`Registros em ${out}`);
    return failures > 0 ? 1 : 0;
  }

  console.error(`Comando desconhecido: ${command}\n\n${HELP}`);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
