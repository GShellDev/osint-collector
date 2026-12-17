import { readFile } from "node:fs/promises";
import type { CollectionTarget } from "../../core/types.js";

/**
 * Configuração de fontes em JSON: { "sources": [CollectionTarget, ...] }.
 * Segredos nunca entram aqui — só o nome da variável de ambiente
 * (options.authEnv). Exemplo em examples/sources.example.json.
 */
export async function loadSources(path: string): Promise<CollectionTarget[]> {
  const parsed = JSON.parse(await readFile(path, "utf8")) as { sources?: unknown };
  if (!Array.isArray(parsed.sources)) {
    throw new Error(`Configuração inválida em ${path}: esperado { "sources": [...] }`);
  }
  return parsed.sources.map((source, index) => {
    const s = source as Partial<CollectionTarget>;
    if (!s.collector || !s.url) {
      throw new Error(`Fonte #${index + 1} em ${path} sem "collector" ou "url"`);
    }
    return s as CollectionTarget;
  });
}

/** User-Agent genérico quando nada foi configurado — defina um com contato. */
export const DEFAULT_USER_AGENT =
  "osint-collector/0.1 (defina OSINT_USER_AGENT com contato)";

export function userAgentFromEnv(): string {
  return process.env.OSINT_USER_AGENT ?? DEFAULT_USER_AGENT;
}
