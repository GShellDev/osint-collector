import { defineConfig } from "@playwright/test";

/**
 * Testes de integração do coletor via browser.
 * Rodam apenas contra fixtures locais (servidor HTTP de teste);
 * nenhum site externo é acessado. Instalação: npx playwright install chromium
 */
export default defineConfig({
  testDir: "tests-integration",
  timeout: 30_000,
  workers: 1,
  use: {
    headless: true,
    trace: "off", // evidência opcional; ligue pontualmente ao depurar
    screenshot: "off",
  },
});
