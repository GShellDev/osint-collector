/**
 * Raiz de composição (composition root): único ponto que conhece núcleo e
 * adaptadores concretos ao mesmo tempo e os liga. CLI e API programática
 * passam por aqui; o núcleo (src/core/) não importa nenhum adaptador.
 */
import type { CollectionTarget } from "./core/types.js";
import type { CollectorPort, HttpPort, RecordSinkPort } from "./core/ports.js";
import { runTarget, type RunResult } from "./core/pipeline.js";
import { builtinCollectors } from "./adapters/collectors/index.js";
import { createHttpClient, type HttpClientOptions } from "./adapters/http/fetch-http.js";
import { userAgentFromEnv } from "./adapters/config/sources.js";
import { CompositeSink } from "./adapters/output/composite.js";
import { MemorySink } from "./adapters/output/memory.js";

export interface CollectorSystemOptions {
  /** User-Agent identificável com contato. Padrão: OSINT_USER_AGENT ou genérico. */
  userAgent?: string;
  /** Opções do adaptador HTTP padrão (timeout, rate limiting, robots). */
  httpOptions?: Omit<HttpClientOptions, "userAgent">;
  /** Porta HTTP customizada (substitui o adaptador padrão). */
  http?: HttpPort;
  /**
   * Destinos dos registros (porta de saída). Padrão: memória — os registros
   * voltam no resultado de collect(). Vários destinos viram um composto.
   */
  sinks?: RecordSinkPort[];
  /** Adaptadores coletores adicionais do sistema integrador. */
  collectors?: CollectorPort[];
  /** Incluir os adaptadores embutidos (rss, http-json, web-page, browser). Padrão: true. */
  includeBuiltinCollectors?: boolean;
}

export interface CollectorSystem {
  /** Adaptadores coletores registrados. */
  listCollectors(): CollectorPort[];
  /** Registra um adaptador coletor customizado. Nome duplicado é erro. */
  registerCollector(collector: CollectorPort): void;
  getCollector(name: string): CollectorPort;
  /** Coleta um alvo: normaliza, deduplica, entrega aos destinos e devolve os registros novos. */
  collect(target: CollectionTarget): Promise<RunResult>;
  /** Coleta vários alvos em sequência; o primeiro erro interrompe (ver CLI para erro por alvo). */
  collectAll(targets: CollectionTarget[]): Promise<RunResult[]>;
  /** User-Agent identificável em uso (porta HTTP e contexto dos coletores). */
  readonly userAgent: string;
  /** Porta HTTP em uso (com as salvaguardas, se for o adaptador padrão). */
  readonly http: HttpPort;
  /** Destino composto em uso. */
  readonly sink: RecordSinkPort;
}

export function createCollectorSystem(options: CollectorSystemOptions = {}): CollectorSystem {
  // User-Agent resolvido uma vez e compartilhado: porta HTTP e contexto dos
  // coletores (browser) identificam-se igual na mesma execução. Com porta
  // HTTP customizada, o contexto continua levando este valor ao browser.
  const userAgent = options.userAgent ?? userAgentFromEnv();
  const http =
    options.http ??
    createHttpClient({
      userAgent,
      ...options.httpOptions,
    });
  const sinks = options.sinks ?? [new MemorySink()];
  const sink = sinks.length === 1 ? sinks[0] : new CompositeSink(sinks);

  const registry = new Map<string, CollectorPort>();
  const registerCollector = (collector: CollectorPort): void => {
    if (registry.has(collector.name)) {
      throw new Error(`Adaptador coletor já registrado: "${collector.name}"`);
    }
    registry.set(collector.name, collector);
  };
  if (options.includeBuiltinCollectors ?? true) {
    for (const collector of builtinCollectors) registerCollector(collector);
  }
  for (const collector of options.collectors ?? []) registerCollector(collector);

  const getCollector = (name: string): CollectorPort => {
    const collector = registry.get(name);
    if (!collector) {
      throw new Error(
        `Coletor desconhecido: "${name}". Disponíveis: ${[...registry.keys()].join(", ")}`,
      );
    }
    return collector;
  };

  const collect = (target: CollectionTarget): Promise<RunResult> =>
    runTarget(target, getCollector(target.collector), { http, userAgent }, sink);

  return {
    listCollectors: () => [...registry.values()],
    registerCollector,
    getCollector,
    collect,
    async collectAll(targets) {
      const results: RunResult[] = [];
      for (const target of targets) results.push(await collect(target));
      return results;
    },
    userAgent,
    http,
    sink,
  };
}
