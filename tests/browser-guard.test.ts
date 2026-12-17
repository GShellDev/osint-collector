import { test } from "node:test";
import assert from "node:assert/strict";
import { browserCollector } from "../src/adapters/collectors/browser/index.js";
import type { CollectorContext } from "../src/core/ports.js";

/**
 * Guarda do coletor browser sem abrir browser: alvo privado/local deve
 * falhar antes de qualquer navegação (e antes do import do Playwright).
 * Interceptação de sub-requisições e User-Agent do contexto são cobertos
 * nos testes de integração (tests-integration/).
 */

const ctx: CollectorContext = {
  http: {
    get: async () => {
      throw new Error("sem rede neste teste");
    },
  },
  userAgent: "osint-collector-test/0.1",
};

async function collectAll(url: string, options?: Record<string, unknown>) {
  const items = [];
  for await (const item of browserCollector.collect(
    { collector: "browser", url, ...(options ? { options } : {}) },
    ctx,
  )) {
    items.push(item);
  }
  return items;
}

test("browser recusa localhost e IP privado antes de navegar", async () => {
  for (const url of [
    "http://localhost:2375/version",
    "http://127.0.0.1:8080/admin",
    "http://169.254.169.254/latest/meta-data/",
    "http://192.168.0.1/admin",
    "http://[::1]/admin",
    "http://[fe80::1]/admin",
  ]) {
    await assert.rejects(() => collectAll(url), /Host privado\/local recusado/, url);
  }
});

test("browser recusa protocolo fora de http/https e credenciais embutidas", async () => {
  await assert.rejects(() => collectAll("file:///etc/passwd"), /Protocolo não permitido/);
  await assert.rejects(
    () => collectAll("https://usuario:senha@exemplo.org/"),
    /credenciais embutidas/,
  );
  // Nem a opção de teste libera protocolo/credenciais.
  await assert.rejects(
    () => collectAll("file:///etc/passwd", { allowPrivateHosts: true }),
    /Protocolo não permitido/,
  );
});
