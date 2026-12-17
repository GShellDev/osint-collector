/**
 * Tipos centrais do sistema de coleta.
 *
 * Todo registro coletado carrega proveniência obrigatória: fonte, URL,
 * instante da coleta, hash do conteúdo e o coletor (com versão) que o
 * produziu. Sem proveniência, o registro não entra no armazenamento —
 * ver docs/METHODOLOGY.md (cadeia de custódia).
 */

/** Avaliação estilo Admiralty: confiabilidade da fonte × credibilidade da informação. */
export interface Reliability {
  /** A (totalmente confiável) a F (não avaliável). */
  source: "A" | "B" | "C" | "D" | "E" | "F";
  /** 1 (confirmada) a 6 (não avaliável). */
  information: 1 | 2 | 3 | 4 | 5 | 6;
}

/** Item bruto devolvido por um coletor, antes da normalização. */
export interface RawItem {
  /** URL canônica do item (obrigatória). */
  url: string;
  title?: string;
  /** Data de publicação declarada pela fonte (ISO 8601), se houver. */
  publishedAt?: string;
  /** Conteúdo textual principal do item. */
  content: string;
  /** Metadados específicos da fonte (autor, tags, ids externos etc.). */
  metadata?: Record<string, unknown>;
}

/** Registro normalizado e armazenado, com proveniência completa. */
export interface NormalizedRecord {
  /** Identificador estável: hash de (fonte + URL + conteúdo). */
  id: string;
  source: {
    /** Nome legível da fonte (ex.: nome do feed ou domínio). */
    name: string;
    /** URL de onde o item foi coletado. */
    url: string;
  };
  collector: {
    name: string;
    version: string;
  };
  /** Instante da coleta (ISO 8601, UTC). */
  collectedAt: string;
  publishedAt?: string;
  title?: string;
  content: string;
  /** SHA-256 hex do conteúdo normalizado. */
  contentHash: string;
  metadata: Record<string, unknown>;
  reliability?: Reliability;
}

/** Alvo de coleta configurado pelo operador. */
export interface CollectionTarget {
  /** Nome do coletor registrado (ex.: "rss", "http-json", "web-page"). */
  collector: string;
  /** URL pública a coletar. */
  url: string;
  /** Nome legível da fonte; padrão: hostname da URL. */
  sourceName?: string;
  /** Opções específicas do coletor (ver README de cada módulo). */
  options?: Record<string, unknown>;
  /** Avaliação Admiralty atribuída pelo operador a esta fonte. */
  reliability?: Reliability;
}

/** Contexto entregue aos coletores: acesso HTTP com salvaguardas. */
export interface CollectorContext {
  http: HttpClient;
}

/** Cliente HTTP com robots.txt, rate limiting, timeout e User-Agent. */
export interface HttpClient {
  get(url: string, init?: { headers?: Record<string, string> }): Promise<{
    status: number;
    headers: Headers;
    text: string;
  }>;
}

/**
 * Interface comum de todos os coletores plugáveis.
 * Um coletor novo implementa esta interface e é registrado em
 * src/collectors/index.ts — ver docs/COLLECTORS.md.
 */
export interface Collector {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  collect(target: CollectionTarget, ctx: CollectorContext): AsyncIterable<RawItem>;
}
