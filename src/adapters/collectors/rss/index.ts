import type { CollectorPort, RawItem } from "../../../core/ports.js";

/** Decodifica CDATA e entidades XML/HTML básicas. */
export function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function tag(block: string, name: string): string | undefined {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return match ? decodeXml(match[1]) : undefined;
}

function stripTags(html: string): string {
  return decodeXml(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/**
 * Parser mínimo de RSS 2.0 e Atom, sem dependências.
 * Suficiente para feeds públicos bem-formados; feeds exóticos podem pedir
 * um parser completo no futuro (registrar a decisão em ADR).
 */
export function parseFeed(xml: string, feedUrl: string): RawItem[] {
  const items: RawItem[] = [];
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];

  for (const block of blocks) {
    const title = tag(block, "title");
    let link = tag(block, "link");
    if (!link) {
      const href = block.match(/<link[^>]*href="([^"]+)"/i);
      link = href ? decodeXml(href[1]) : undefined;
    }
    const guid = tag(block, "guid") ?? tag(block, "id");
    const url = link ?? guid ?? feedUrl;
    const rawDate = tag(block, "pubDate") ?? tag(block, "published") ?? tag(block, "updated");
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const body =
      tag(block, "content:encoded") ?? tag(block, "content") ?? tag(block, "description") ?? tag(block, "summary") ?? "";
    const author = tag(block, "author") ?? tag(block, "dc:creator");

    items.push({
      url,
      ...(title ? { title: stripTags(title) } : {}),
      ...(parsedDate && !Number.isNaN(parsedDate.getTime())
        ? { publishedAt: parsedDate.toISOString() }
        : {}),
      content: stripTags(body) || (title ? stripTags(title) : ""),
      metadata: { feedUrl, ...(guid ? { guid } : {}), ...(author ? { author } : {}) },
    });
  }
  return items;
}

export const rssCollector: CollectorPort = {
  name: "rss",
  version: "0.1.0",
  description: "Coleta itens de feeds RSS 2.0 e Atom públicos.",
  async *collect(target, ctx) {
    const { text } = await ctx.http.get(target.url, {
      headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
    });
    yield* parseFeed(text, target.url);
  },
};
