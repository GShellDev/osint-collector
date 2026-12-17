# Adaptador de configuração

Lê a configuração de fontes em JSON (`{ "sources": [...] }`, exemplo em
`examples/sources.example.json`) e o User-Agent do ambiente
(`OSINT_USER_AGENT`). Segredos nunca entram na configuração — só o nome
da variável de ambiente (`options.authEnv`).

- `sources.ts` — `loadSources` e `userAgentFromEnv`.
- `env.ts` — `loadDotEnv`: carrega o `.env` do diretório atual via
  `process.loadEnvFile()` (Node ≥ 20.12), sem sobrescrever variáveis já
  exportadas no shell. Chamado só na entrada da CLI.
