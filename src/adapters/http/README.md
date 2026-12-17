# Adaptador HTTP

Implementa a porta **`HttpPort`** (`src/core/ports.ts`): é por onde todos
os adaptadores coletores acessam a rede. Centraliza as salvaguardas —
`robots.txt`, rate limiting por host, timeout (15s), User-Agent
identificável, apenas http/https sem credenciais embutidas, recusa de
hosts privados/locais/reservados e teto de tamanho da resposta.
401/403/429 são erros reportados, nunca contornados. Decisão e limites:
`docs/adr/0003-salvaguardas-de-coleta.md`.

- `fetch-http.ts` — `createHttpClient(options)`, sobre o `fetch` do Node.
  Redirecionamentos são seguidos **manualmente** (máx. 5, opção
  `maxRedirects`): cada `Location` é revalidado como URL nova e reaplica
  `robots.txt` e rate limiting do novo host — destino público não
  redireciona a coleta para a rede local (SSRF). O corpo é lido em fluxo
  com teto de bytes (padrão 5 MiB, opção `maxResponseBytes`); exceder
  aborta com erro claro, sem registro parcial. `robots.txt` é lido até
  512 KiB (prefixo, RFC 9309) e redirect dele não é seguido.
- `public-host.ts` — validação compartilhada de host público
  (`assertPublicHttpUrl`, `isPrivateOrReservedHost`), reusada pelo
  adaptador `browser`. Recusa faixas IPv4/IPv6 não globais (privadas,
  loopback, link-local, CGNAT, documentação, multicast, reservadas),
  `localhost`/`*.local`/`*.internal` e rótulo único. Limite conhecido:
  DNS rebinding não é detectado (ver ADR 0003).
- `robots.ts` — parser mínimo de `robots.txt` (RFC 9309), reusado pelo
  adaptador `browser` antes de navegar.

Opção `allowPrivateHosts` existe **só para testes** com fixtures locais:
é insegura, desliga a recusa de host privado e nunca deve ser ligada em
produção (a CLI não a expõe).

Para substituir (ex.: proxy corporativo, cache): implemente `HttpPort`
mantendo as salvaguardas e passe em `createCollectorSystem({ http })`.
Guia: `docs/ADAPTERS.md`.
