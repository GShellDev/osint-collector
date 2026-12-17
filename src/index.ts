/**
 * API programática pública do osint-collector (ferramenta de integração).
 *
 * Um sistema externo importa daqui: cria o sistema com
 * createCollectorSystem(), registra adaptadores próprios (coletor, saída,
 * HTTP) implementando as portas do núcleo e recebe registros normalizados
 * em memória ou nos destinos configurados. Guia: docs/INTEGRATION.md.
 */

// Composição: monta núcleo + adaptadores
export {
  createCollectorSystem,
  type CollectorSystem,
  type CollectorSystemOptions,
} from "./composition.js";

// Portas (interfaces que adaptadores implementam) e tipos de domínio
export type {
  CollectorPort,
  CollectorContext,
  HttpPort,
  RecordSinkPort,
  Collector,
  HttpClient,
} from "./core/ports.js";
export type {
  CollectionTarget,
  NormalizedRecord,
  RawItem,
  Reliability,
} from "./core/types.js";

// Núcleo: pipeline e normalização (uso avançado, sem composição)
export { normalize, runTarget, type RunResult } from "./core/pipeline.js";

// Adaptadores embutidos
export {
  builtinCollectors,
  collectors,
  getCollector,
  rssCollector,
  httpJsonCollector,
  webPageCollector,
  browserCollector,
} from "./adapters/collectors/index.js";
export {
  createHttpClient,
  DEFAULT_MAX_RESPONSE_BYTES,
  DEFAULT_MAX_REDIRECTS,
  type HttpClientOptions,
} from "./adapters/http/fetch-http.js";
// Validação de host público compartilhada — para quem implementa HttpPort
// ou coletor próprio manter a mesma recusa de hosts privados (ADR 0003).
export {
  assertPublicHttpUrl,
  isPrivateOrReservedHost,
  type PublicHostOptions,
} from "./adapters/http/public-host.js";
export { JsonlStore } from "./adapters/storage/jsonl/index.js";
export { MemorySink } from "./adapters/output/memory.js";
export { StdoutSink } from "./adapters/output/stdout.js";
export { WebhookSink, type WebhookSinkOptions } from "./adapters/output/webhook.js";
export { CompositeSink } from "./adapters/output/composite.js";
export { loadSources } from "./adapters/config/sources.js";
