import type { CollectorPort } from "../../core/ports.js";
import { rssCollector } from "./rss/index.js";
import { httpJsonCollector } from "./http-json/index.js";
import { webPageCollector } from "./web-page/index.js";
import { browserCollector } from "./browser/index.js";

/**
 * Adaptadores coletores embutidos (implementam CollectorPort).
 * Para adicionar um adaptador novo ao projeto: crie
 * src/adapters/collectors/<nome>/index.ts (+ README.md) e acrescente aqui.
 * Sistemas externos não precisam mexer neste arquivo: registram o próprio
 * adaptador pela API pública (registerCollector). Ver docs/ADAPTERS.md.
 */
export const builtinCollectors: readonly CollectorPort[] = [
  rssCollector,
  httpJsonCollector,
  webPageCollector,
  browserCollector,
];

/** Mapa nome → adaptador embutido (compatibilidade). */
export const collectors: ReadonlyMap<string, CollectorPort> = new Map(
  builtinCollectors.map((c) => [c.name, c]),
);

export function getCollector(name: string): CollectorPort {
  const collector = collectors.get(name);
  if (!collector) {
    throw new Error(
      `Coletor desconhecido: "${name}". Disponíveis: ${[...collectors.keys()].join(", ")}`,
    );
  }
  return collector;
}

export { rssCollector, httpJsonCollector, webPageCollector, browserCollector };
