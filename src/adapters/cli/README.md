# Adaptador de entrada CLI

Traduz argumentos de linha de comando em chamadas ao sistema montado pela
composição (`src/composition.ts`): comandos `list-collectors` e `collect`,
destinos `--out` (JSONL), `--stdout` e `--webhook` combináveis. Nenhuma
regra de coleta vive aqui. Uso completo: `node dist/src/adapters/cli/main.js --help`
e README principal.
