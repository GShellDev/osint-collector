import type { CollectionTarget, NormalizedRecord, RawItem } from "./types.js";
import type { CollectorContext, CollectorPort, RecordSinkPort } from "./ports.js";
import { normalizeContent, sha256 } from "./hash.js";

export interface RunResult {
  target: CollectionTarget;
  collected: number;
  /**
   * Registros entregues nesta execução: novos ou que faltavam a algum
   * destino do composto (deduplicação por destino, ver CompositeSink).
   */
  stored: number;
  /** Registros que todos os destinos já conheciam (nada foi entregue). */
  duplicates: number;
  /** Registros entregues nesta execução (os duplicados não entram). */
  records: NormalizedRecord[];
}

/** Normaliza um item bruto, anexando proveniência completa. */
export function normalize(
  item: RawItem,
  target: CollectionTarget,
  collector: CollectorPort,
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
 * Pipeline do núcleo: coleta (porta de entrada) → normalização com
 * proveniência → saída (porta de registros), com deduplicação por id.
 * Não conhece nenhum adaptador concreto; quem monta as peças é a
 * composição (src/composition.ts). Um alvo que falha não derruba os
 * demais quando o chamador executa alvo a alvo (ver CLI).
 */
export async function runTarget(
  target: CollectionTarget,
  collector: CollectorPort,
  ctx: CollectorContext,
  sink: RecordSinkPort,
): Promise<RunResult> {
  const known = await sink.knownIds();
  const records: NormalizedRecord[] = [];
  let collected = 0;
  let duplicates = 0;

  for await (const item of collector.collect(target, ctx)) {
    collected++;
    const record = normalize(item, target, collector);
    if (known.has(record.id)) {
      duplicates++;
      continue;
    }
    await sink.append(record);
    known.add(record.id);
    records.push(record);
  }
  return { target, collected, stored: records.length, duplicates, records };
}
