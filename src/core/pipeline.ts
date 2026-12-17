import type {
  CollectionTarget,
  Collector,
  CollectorContext,
  NormalizedRecord,
  RawItem,
} from "./types.js";
import { normalizeContent, sha256 } from "./hash.js";
import type { JsonlStore } from "../storage/jsonl.js";

export interface RunResult {
  target: CollectionTarget;
  collected: number;
  stored: number;
  duplicates: number;
}

/** Normaliza um item bruto, anexando proveniência completa. */
export function normalize(
  item: RawItem,
  target: CollectionTarget,
  collector: Collector,
  collectedAt = new Date(),
): NormalizedRecord {
  const content = normalizeContent(item.content);
  const contentHash = sha256(content);
  const sourceName = target.sourceName ?? new URL(target.url).hostname;
  return {
    id: sha256(`${sourceName}\n${item.url}\n${contentHash}`),
    source: { name: sourceName, url: item.url },
    collector: { name: collector.name, version: collector.version },
    collectedAt: collectedAt.toISOString(),
    ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
    ...(item.title ? { title: item.title } : {}),
    content,
    contentHash,
    metadata: item.metadata ?? {},
    ...(target.reliability ? { reliability: target.reliability } : {}),
  };
}

/**
 * Pipeline: coleta → normalização → armazenamento, com deduplicação por id.
 * Um alvo que falha não derruba os demais; o erro é propagado ao chamador
 * por alvo (ver CLI) para ficar visível no relatório da execução.
 */
export async function runTarget(
  target: CollectionTarget,
  collector: Collector,
  ctx: CollectorContext,
  store: JsonlStore,
): Promise<RunResult> {
  const known = await store.knownIds();
  let collected = 0;
  let stored = 0;
  let duplicates = 0;

  for await (const item of collector.collect(target, ctx)) {
    collected++;
    const record = normalize(item, target, collector);
    if (known.has(record.id)) {
      duplicates++;
      continue;
    }
    await store.append(record);
    known.add(record.id);
    stored++;
  }
  return { target, collected, stored, duplicates };
}
