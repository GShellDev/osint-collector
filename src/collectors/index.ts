import type { Collector } from "../core/types.js";
import { rssCollector } from "./rss/index.js";
import { httpJsonCollector } from "./http-json/index.js";
import { webPageCollector } from "./web-page/index.js";
import { browserCollector } from "./browser/index.js";

/**
 * Registro de coletores plugáveis. Para adicionar um coletor novo:
 * crie src/collectors/<nome>/index.ts (+ README.md), importe aqui e
 * acrescente ao mapa. Passo a passo em docs/COLLECTORS.md.
 */
export const collectors: ReadonlyMap<string, Collector> = new Map(
  [rssCollector, httpJsonCollector, webPageCollector, browserCollector].map((c) => [c.name, c]),
);

export function getCollector(name: string): Collector {
  const collector = collectors.get(name);
  if (!collector) {
    throw new Error(
      `Coletor desconhecido: "${name}". Disponíveis: ${[...collectors.keys()].join(", ")}`,
    );
  }
  return collector;
}
