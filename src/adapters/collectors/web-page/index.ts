import type { CollectorPort, RawItem } from "../../../core/ports.js";
import { decodeXml } from "../rss/index.js";

/**
 * Coletor de página web pública: título, metadados (description, Open Graph,
 * canonical, idioma) e texto visível. Sem JavaScript, sem login, sem bypass:
 * página que exige autenticação ou bloqueia robôs retorna erro reportado.
 * Opção: maxContentChars (padrão 50_000) limita o texto armazenado.
 */

function meta(html: string, key: string): string | undefined {
  const patterns = [
    new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${key}["']`, "i"),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return decodeXml(match[1]);
  }
  return undefined;
}

export function extractPage(html: string, url: string, maxContentChars = 50_000): RawItem {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeXml(titleMatch[1].replace(/\s+/g, " ")) : undefined;
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1];
  const lang = html.match(/<html[^>]+lang=["']([^"']+)["']/i)?.[1];

  const text = decodeXml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, maxContentChars);

  const description = meta(html, "description") ?? meta(html, "og:description");
  const publishedAt = meta(html, "article:published_time");
  const parsedDate = publishedAt ? new Date(publishedAt) : null;

  return {
    url: canonical ? new URL(canonical, url).toString() : url,
    ...(title ? { title } : {}),
    ...(parsedDate && !Number.isNaN(parsedDate.getTime())
      ? { publishedAt: parsedDate.toISOString() }
      : {}),
    content: text,
    metadata: {
      pageUrl: url,
      ...(description ? { description } : {}),
      ...(lang ? { lang } : {}),
      ...(meta(html, "og:type") ? { ogType: meta(html, "og:type") } : {}),
    },
  };
}

export const webPageCollector: CollectorPort = {
  name: "web-page",
  version: "0.1.0",
  description: "Coleta metadados e texto visível de uma página web pública.",
  async *collect(target, ctx) {
    const max = Number(target.options?.maxContentChars ?? 50_000);
    const { text } = await ctx.http.get(target.url, { headers: { accept: "text/html" } });
    yield extractPage(text, target.url, Number.isFinite(max) && max > 0 ? max : 50_000);
  },
};
