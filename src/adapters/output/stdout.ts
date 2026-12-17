import type { NormalizedRecord } from "../../core/types.js";
import type { RecordSinkPort } from "../../core/ports.js";

/**
 * Adaptador de saída para stdout (implementa RecordSinkPort): um registro
 * JSON por linha, para encadear com outras ferramentas
 * (`osint-collector collect ... --stdout | jq ...`).
 * Sem memória entre execuções: a deduplicação vale só dentro da execução;
 * quem consome o fluxo deduplica pelo `id` do registro.
 */
export class StdoutSink implements RecordSinkPort {
  constructor(
    private readonly stream: { write(chunk: string): unknown } = process.stdout,
  ) {}

  async knownIds(): Promise<Set<string>> {
    return new Set();
  }

  async append(record: NormalizedRecord): Promise<void> {
    this.stream.write(JSON.stringify(record) + "\n");
  }
}
