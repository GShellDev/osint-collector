import type { CollectorPort, RawItem } from "../../../core/ports.js";

/**
 * Coletor genérico de APIs HTTP JSON públicas.
 *
 * Opções (target.options):
 * - itemsPath: caminho pontilhado até o array de itens (ex.: "data.results").
 *   Sem ele, aceita array na raiz ou objeto único.
 * - fields: mapeamento { title, url, publishedAt, content } com caminhos
 *   pontilhados dentro de cada item. Sem mapeamento, usa nomes comuns.
 * - authEnv: nome da variável de ambiente com a chave; enviada como
 *   "Authorization: Bearer <valor>". A chave nunca vai para o repositório
 *   nem para a configuração versionada — só o nome da variável.
 * - headers: cabeçalhos extras não sensíveis.
 */

function getPath(obj: unknown, path: string): unknown {
  let current: unknown = obj;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

export function mapJsonItems(payload: unknown, targetUrl: string, options: Record<string, unknown>): RawItem[] {
  const itemsPath = asString(options.itemsPath);
  const rawItems = itemsPath ? getPath(payload, itemsPath) : payload;
  const list = Array.isArray(rawItems) ? rawItems : [rawItems];
  const fields = (options.fields ?? {}) as Record<string, string>;

  const pick = (item: unknown, field: string, fallbacks: string[]): string | undefined => {
    if (fields[field]) return asString(getPath(item, fields[field]));
    for (const name of fallbacks) {
      const value = asString(getPath(item, name));
      if (value) return value;
    }
    return undefined;
  };

  return list
    .filter((item) => item !== null && typeof item === "object")
    .map((item) => {
      const title = pick(item, "title", ["title", "name", "headline"]);
      const url = pick(item, "url", ["url", "link", "permalink"]) ?? targetUrl;
      const publishedAt = pick(item, "publishedAt", ["publishedAt", "published_at", "date", "created_at"]);
      const content =
        pick(item, "content", ["content", "description", "summary", "text", "body"]) ??
        JSON.stringify(item);
      const parsedDate = publishedAt ? new Date(publishedAt) : null;
      return {
        url,
        ...(title ? { title } : {}),
        ...(parsedDate && !Number.isNaN(parsedDate.getTime())
          ? { publishedAt: parsedDate.toISOString() }
          : {}),
        content,
        metadata: { apiUrl: targetUrl },
      } satisfies RawItem;
    });
}

export const httpJsonCollector: CollectorPort = {
  name: "http-json",
  version: "0.1.0",
  description: "Coleta itens de APIs HTTP JSON públicas, com mapeamento de campos configurável.",
  async *collect(target, ctx) {
    const options = target.options ?? {};
    const headers: Record<string, string> = {
      accept: "application/json",
      ...((options.headers as Record<string, string> | undefined) ?? {}),
    };
    const authEnv = asString(options.authEnv);
    if (authEnv) {
      const secret = process.env[authEnv];
      if (!secret) throw new Error(`Variável de ambiente ${authEnv} não definida (chave da API)`);
      headers.authorization = `Bearer ${secret}`;
    }
    const { text } = await ctx.http.get(target.url, { headers });
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`Resposta de ${target.url} não é JSON válido`);
    }
    yield* mapJsonItems(payload, target.url, options);
  },
};
