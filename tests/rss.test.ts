import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "../src/adapters/collectors/rss/index.js";

const RSS = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Feed</title>
<item><title>Primeiro &amp; item</title><link>https://exemplo.org/1</link>
<guid>id-1</guid><pubDate>Wed, 17 Dec 2026 12:00:00 GMT</pubDate>
<description><![CDATA[<p>Resumo <b>um</b></p>]]></description></item>
<item><title>Segundo</title><link>https://exemplo.org/2</link>
<description>Resumo dois</description></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Feed</title>
<entry><title>Entrada</title><link href="https://exemplo.org/a"/>
<id>urn:a</id><published>2026-12-17T12:00:00Z</published>
<summary>Texto da entrada</summary></entry></feed>`;

test("parseFeed lê RSS 2.0 com CDATA, entidades e datas", () => {
  const items = parseFeed(RSS, "https://exemplo.org/feed.xml");
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "Primeiro & item");
  assert.equal(items[0].url, "https://exemplo.org/1");
  assert.equal(items[0].publishedAt, "2026-12-17T12:00:00.000Z");
  assert.match(items[0].content, /Resumo um/);
  assert.equal(items[0].metadata?.guid, "id-1");
});

test("parseFeed lê Atom com link href", () => {
  const items = parseFeed(ATOM, "https://exemplo.org/atom.xml");
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://exemplo.org/a");
  assert.equal(items[0].content, "Texto da entrada");
});
