# Adaptador de entrada CLI

Traduz argumentos de linha de comando em chamadas ao sistema montado pela
composição (`src/composition.ts`): comandos `list-collectors` e `collect`,
destinos `--out` (JSONL), `--stdout` e `--webhook` combináveis. Nenhuma
regra de coleta vive aqui. Ao iniciar, carrega o `.env` do diretório de
trabalho atual (`process.loadEnvFile()`, sem dependência nova; variável
já exportada no shell vence o arquivo) — é o único ponto que carrega
`.env`; a API programática não toca o ambiente do integrador. Uso
completo: `node dist/src/adapters/cli/main.js --help` e README principal.
