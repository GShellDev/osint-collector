import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadDotEnv } from "../src/adapters/config/env.js";
import { userAgentFromEnv } from "../src/adapters/config/sources.js";

/**
 * Regressão: o `.env` nunca era carregado — OSINT_USER_AGENT e segredos
 * colocados só nele eram ignorados pela CLI.
 */

const VARS = ["OSINT_TESTE_DOTENV", "OSINT_TESTE_DOTENV_SHELL", "OSINT_USER_AGENT"];

function clearVars() {
  for (const name of VARS) delete process.env[name];
}

test("loadDotEnv carrega variáveis do .env", async () => {
  clearVars();
  const dir = await mkdtemp(join(tmpdir(), "osint-env-"));
  const path = join(dir, ".env");
  await writeFile(path, "OSINT_TESTE_DOTENV=do-arquivo\nOSINT_USER_AGENT=agente-do-dotenv/1.0\n");
  try {
    assert.equal(loadDotEnv(path), true);
    assert.equal(process.env.OSINT_TESTE_DOTENV, "do-arquivo");
    assert.equal(userAgentFromEnv(), "agente-do-dotenv/1.0");
  } finally {
    clearVars();
  }
});

test("variável já exportada no shell vence a do .env", async () => {
  clearVars();
  const dir = await mkdtemp(join(tmpdir(), "osint-env-"));
  const path = join(dir, ".env");
  await writeFile(
    path,
    "OSINT_TESTE_DOTENV_SHELL=do-arquivo\nOSINT_TESTE_DOTENV=do-arquivo\n",
  );
  process.env.OSINT_TESTE_DOTENV_SHELL = "do-shell";
  try {
    assert.equal(loadDotEnv(path), true);
    assert.equal(process.env.OSINT_TESTE_DOTENV_SHELL, "do-shell");
    assert.equal(process.env.OSINT_TESTE_DOTENV, "do-arquivo");
  } finally {
    clearVars();
  }
});

test(".env ausente não é erro; .env ilegível é erro claro", async () => {
  const dir = await mkdtemp(join(tmpdir(), "osint-env-"));
  assert.equal(loadDotEnv(join(dir, ".env-inexistente")), false);
  const asDir = join(dir, ".env");
  await mkdir(asDir);
  assert.throws(() => loadDotEnv(asDir), /Não foi possível carregar/);
});

/** Caminho da CLI compilada (npm test compila antes de rodar). */
function cliPath(): string {
  const here = dirname(fileURLToPath(import.meta.url)); // dist/tests
  return join(here, "..", "src", "adapters", "cli", "main.js");
}

test("CLI carrega o .env do diretório atual ao iniciar", async () => {
  const dir = await mkdtemp(join(tmpdir(), "osint-cli-env-"));
  // .env válido: CLI funciona normalmente.
  await writeFile(join(dir, ".env"), "OSINT_USER_AGENT=agente-cli/1.0 (+contato: teste)\n");
  const ok = spawnSync(process.execPath, [cliPath(), "list-collectors"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /browser/);

  // .env ilegível (diretório): a CLI falha alto em vez de ignorar em
  // silêncio — prova de que o carregamento acontece na entrada.
  const broken = await mkdtemp(join(tmpdir(), "osint-cli-env-"));
  await mkdir(join(broken, ".env"));
  const fail = spawnSync(process.execPath, [cliPath(), "list-collectors"], {
    cwd: broken,
    encoding: "utf8",
  });
  assert.equal(fail.status, 1);
  assert.match(fail.stderr, /Não foi possível carregar \.env/);
});
