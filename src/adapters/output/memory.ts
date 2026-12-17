import type { NormalizedRecord } from "../../core/types.js";
import type { RecordSinkPort } from "../../core/ports.js";

/**
 * Adaptador de saída em memória (implementa RecordSinkPort).
 * Padrão da API programática: o sistema integrador recebe os registros
 * normalizados em memória, sem arquivo nem rede. Também é a base dos
 * testes. Deduplicação vale enquanto a instância viver.
 */
export class MemorySink implements RecordSinkPort {
  readonly records: NormalizedRecord[] = [];

  async knownIds(): Promise<Set<string>> {
    return new Set(this.records.map((r) => r.id));
  }

  async append(record: NormalizedRecord): Promise<void> {
    this.records.push(record);
  }
}
