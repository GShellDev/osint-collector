/**
 * Carregamento do arquivo `.env` na entrada da CLI, via
 * `process.loadEnvFile()` do Node (≥ 20.12) — sem dependência nova.
 *
 * Semântica:
 * - `.env` é procurado no diretório de trabalho atual (onde o operador
 *   roda a CLI, normalmente a raiz do projeto com o `.env.example`);
 * - variável já exportada no shell **vence** a do `.env` (garantido aqui
 *   por snapshot/restauração, sem depender do detalhe da versão do Node);
 * - `.env` ausente não é erro (operador pode usar só `export`);
 * - `.env` presente mas ilegível é erro claro — nunca ignorado em
 *   silêncio, que foi o defeito original (User-Agent e segredos do `.env`
 *   simplesmente não existiam para o processo).
 *
 * Só a CLI carrega `.env`. A API programática não toca o ambiente do
 * sistema integrador: quem importa a biblioteca define as variáveis (ou
 * passa `userAgent` na composição) por conta própria.
 */
export function loadDotEnv(path = ".env"): boolean {
  if (typeof process.loadEnvFile !== "function") {
    throw new Error(
      "process.loadEnvFile indisponível: o osint-collector requer Node.js ≥ 20.12 para carregar o .env",
    );
  }
  const exportedBefore = { ...process.env };
  try {
    process.loadEnvFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw new Error(
      `Não foi possível carregar ${path}: ${(error as Error).message} — ` +
        `corrija o arquivo ou remova-o e use variáveis exportadas no shell`,
      { cause: error },
    );
  }
  // Shell vence o .env: restaura tudo que já estava exportado.
  for (const [key, value] of Object.entries(exportedBefore)) {
    process.env[key] = value;
  }
  return true;
}
