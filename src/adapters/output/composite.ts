import type { NormalizedRecord } from "../../core/types.js";
import type { RecordSinkPort } from "../../core/ports.js";

/**
 * Adaptador de saída composto (implementa RecordSinkPort): entrega cada
 * registro a vários destinos (ex.: JSONL + webhook), com deduplicação
 * **por destino** — nunca pela união:
 *
 * - `knownIds()` é a **interseção** dos destinos: um registro só é
 *   duplicado (e pulado pelo pipeline) quando **todos** já o têm. Registro
 *   que já está no JSONL mas não no webhook adicionado depois é entregue
 *   ao webhook, sem duplicar no JSONL.
 * - `append(record)` entrega a cada destino que ainda não conhece o id e
 *   pula os que já conhecem. Tenta **todos** os destinos que faltam mesmo
 *   se um falhar; ao final, se houve falha, lança erro agregando as
 *   causas — falha nunca é mascarada. O destino que falhou não é marcado
 *   como entregue, então a próxima execução reentrega só a quem falta.
 * - Destinos sem memória (webhook/stdout, `knownIds` vazio) recebem o
 *   registro a cada nova instância/execução; o receptor deduplica pelo
 *   `id`, como promete docs/INTEGRATION.md. Dentro da vida desta
 *   instância, entregas bem-sucedidas são lembradas (cache por destino),
 *   para o mesmo registro não ser reenviado entre alvos da mesma execução.
 * - O cache por destino é atualizado a cada `knownIds()` (o pipeline o
 *   chama por alvo) unindo o estado atual do destino ao já entregue por
 *   esta instância. Limite: se um destino for esvaziado/rotacionado por
 *   fora enquanto a instância vive, o cache pode pular uma reentrega —
 *   crie uma instância nova (nova execução da CLI) para reler do zero.
 *
 * Todo destino deve ser idempotente pelo `id` do registro.
 */
export class CompositeSink implements RecordSinkPort {
  /** Ids que cada destino já tem (cache alinhado a `sinks`); null = não lido. */
  private knownBySink: Set<string>[] | null = null;

  constructor(private readonly sinks: RecordSinkPort[]) {
    if (sinks.length === 0) throw new Error("CompositeSink exige ao menos um destino");
  }

  /** Relê o estado de cada destino e une ao já entregue por esta instância. */
  private async refresh(): Promise<Set<string>[]> {
    const refreshed: Set<string>[] = [];
    for (let i = 0; i < this.sinks.length; i++) {
      const current = await this.sinks[i].knownIds();
      const merged = new Set(this.knownBySink?.[i] ?? []);
      for (const id of current) merged.add(id);
      refreshed.push(merged);
    }
    this.knownBySink = refreshed;
    return refreshed;
  }

  async knownIds(): Promise<Set<string>> {
    const bySink = await this.refresh();
    const [first, ...rest] = bySink;
    return new Set([...first].filter((id) => rest.every((ids) => ids.has(id))));
  }

  async append(record: NormalizedRecord): Promise<void> {
    const bySink = this.knownBySink ?? (await this.refresh());
    const failures: { index: number; error: Error }[] = [];
    for (let i = 0; i < this.sinks.length; i++) {
      if (bySink[i].has(record.id)) continue; // este destino já tem: não duplica
      try {
        await this.sinks[i].append(record);
        bySink[i].add(record.id);
      } catch (error) {
        // Não marca como entregue: a próxima execução reentrega a este
        // destino. Segue tentando os demais que faltam.
        failures.push({ index: i, error: error as Error });
      }
    }
    if (failures.length > 0) {
      const detail = failures
        .map(({ index, error }) => `destino ${index + 1}: ${error.message}`)
        .join("; ");
      throw new Error(
        `Falha ao entregar registro ${record.id} a ${failures.length} de ` +
          `${this.sinks.length} destinos (${detail}) — destinos que já ` +
          `receberam não serão duplicados; execute de novo para reentregar aos que faltam`,
        { cause: failures[0].error },
      );
    }
  }
}
