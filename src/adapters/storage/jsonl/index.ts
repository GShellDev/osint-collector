import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { NormalizedRecord } from "../../../core/types.js";
import type { RecordSinkPort } from "../../../core/ports.js";

/**
 * Adaptador de saída/armazenamento: arquivo local em JSONL (implementa RecordSinkPort). (um registro JSON por linha).
 * Escolha deliberada desta fase: zero infraestrutura, arquivo inspecionável
 * e versionável fora do repo. Gatilho para evoluir (SQLite/PostgreSQL):
 * volume que torne a leitura completa lenta, consultas ad-hoc frequentes ou
 * múltiplos coletores escrevendo em paralelo — ver docs/adr/0002.
 */
export class JsonlStore implements RecordSinkPort {
  constructor(private readonly filePath: string) {}

  async knownIds(): Promise<Set<string>> {
    try {
      const text = await readFile(this.filePath, "utf8");
      const ids = new Set<string>();
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as { id?: string };
          if (parsed.id) ids.add(parsed.id);
        } catch {
          // linha corrompida é ignorada na deduplicação, nunca apagada
        }
      }
      return ids;
    } catch {
      return new Set();
    }
  }

  async append(record: NormalizedRecord): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await appendFile(this.filePath, JSON.stringify(record) + "\n", "utf8");
  }
}
