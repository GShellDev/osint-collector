import type { NormalizedRecord } from "../../core/types.js";
import type { RecordSinkPort } from "../../core/ports.js";

/**
 * Adaptador de saída composto (implementa RecordSinkPort): entrega cada
 * registro a vários destinos (ex.: JSONL + webhook). `knownIds` é a união
 * dos destinos. Entrega sequencial: se um destino falhar, o erro propaga e
 * destinos anteriores já receberam o registro — por isso todo destino deve
 * ser idempotente pelo `id` do registro.
 */
export class CompositeSink implements RecordSinkPort {
  constructor(private readonly sinks: RecordSinkPort[]) {
    if (sinks.length === 0) throw new Error("CompositeSink exige ao menos um destino");
  }

  async knownIds(): Promise<Set<string>> {
    const union = new Set<string>();
    for (const sink of this.sinks) {
      for (const id of await sink.knownIds()) union.add(id);
    }
    return union;
  }

  async append(record: NormalizedRecord): Promise<void> {
    for (const sink of this.sinks) {
      await sink.append(record);
    }
  }
}
