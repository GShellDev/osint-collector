# Adaptador HTTP

Implementa a porta **`HttpPort`** (`src/core/ports.ts`): é por onde todos
os adaptadores coletores acessam a rede. Centraliza as salvaguardas —
`robots.txt`, rate limiting por host, timeout (15s), User-Agent
identificável, apenas http/https e recusa de hosts privados/locais.
401/403/429 são erros reportados, nunca contornados.

- `fetch-http.ts` — `createHttpClient(options)`, sobre o `fetch` do Node.
- `robots.ts` — parser mínimo de `robots.txt` (RFC 9309), reusado pelo
  adaptador `browser` antes de navegar.

Para substituir (ex.: proxy corporativo, cache): implemente `HttpPort`
mantendo as salvaguardas e passe em `createCollectorSystem({ http })`.
Guia: `docs/ADAPTERS.md`.
