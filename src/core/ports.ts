/**
 * Portas do núcleo (arquitetura hexagonal / portas e adaptadores).
 *
 * O núcleo define estas interfaces e não conhece nenhuma implementação
 * concreta: adaptadores em src/adapters/ as implementam, e a composição
 * (src/composition.ts) liga núcleo + adaptadores. Um sistema externo pode
 * implementar qualquer porta e registrá-la pela API pública (src/index.ts)
 * sem tocar no núcleo. Ver docs/ARCHITECTURE.md e docs/ADAPTERS.md.
 */
import type { CollectionTarget, NormalizedRecord, RawItem } from "./types.js";

export type { CollectionTarget, NormalizedRecord, RawItem, Reliability } from "./types.js";

/**
 * Porta HTTP (saída): como os coletores acessam a rede.
 * A implementação padrão (src/adapters/http/) centraliza as salvaguardas:
 * robots.txt, rate limiting por host, timeout, User-Agent identificável e
 * recusa de hosts privados. Coletor nenhum faz requisição fora desta porta
 * (exceção documentada: navegação do adaptador browser, ADR 0004).
 */
export interface HttpPort {
  get(url: string, init?: { headers?: Record<string, string> }): Promise<{
    status: number;
    headers: Headers;
    text: string;
  }>;
}

/** Contexto entregue aos adaptadores coletores pelo núcleo. */
export interface CollectorContext {
  http: HttpPort;
  /**
   * User-Agent identificável resolvido pela composição — o mesmo enviado
   * pela porta HTTP. Adaptador que acessa a rede fora da porta HTTP
   * (browser, ADR 0004) deve usar este valor, nunca ler o ambiente direto:
   * a identificação não pode divergir entre coletores da mesma execução.
   */
  userAgent: string;
}

/**
 * Porta de coleta (entrada): o que um adaptador coletor implementa.
 * Devolve itens brutos; normalização, proveniência e deduplicação são do
 * núcleo e não podem ser contornados pelo adaptador.
 */
export interface CollectorPort {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  collect(target: CollectionTarget, ctx: CollectorContext): AsyncIterable<RawItem>;
}

/**
 * Porta de saída de registros: destino dos registros normalizados
 * (armazenamento JSONL, stdout, webhook, memória, ou um adaptador do
 * sistema integrador). Semântica de deduplicação **por destino**:
 * `knownIds` devolve os ids que **este** destino já tem, e o pipeline só
 * trata um registro como duplicado quando o destino (ou, no composto,
 * todos os destinos) já o conhece. Destinos sem memória (stdout/webhook)
 * devolvem conjunto vazio: recebem o registro a cada execução e o
 * receptor deduplica pelo `id`. `append` deve ser idempotente pelo `id`
 * e propagar falha — nunca mascarar. Ver CompositeSink e
 * docs/INTEGRATION.md.
 */
export interface RecordSinkPort {
  knownIds(): Promise<Set<string>>;
  append(record: NormalizedRecord): Promise<void>;
}

/** Apelidos de compatibilidade com a API anterior à refatoração hexagonal. */
export type Collector = CollectorPort;
export type HttpClient = HttpPort;
