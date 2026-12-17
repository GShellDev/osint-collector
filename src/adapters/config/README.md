# Adaptador de configuração

Lê a configuração de fontes em JSON (`{ "sources": [...] }`, exemplo em
`examples/sources.example.json`) e o User-Agent do ambiente
(`OSINT_USER_AGENT`). Segredos nunca entram na configuração — só o nome
da variável de ambiente (`options.authEnv`).
