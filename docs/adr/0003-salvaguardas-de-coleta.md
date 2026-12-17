# ADR 0003 — Salvaguardas responsáveis de coleta

Data: 2026-12-17 · Status: aceita

## Contexto

Coleta automatizada de fontes públicas tem limites técnicos, legais e
éticos: robots.txt, termos de uso, LGPD, carga sobre a fonte e barreiras
de acesso (paywall, login, CAPTCHA, anti-bot).

## Decisão

Salvaguardas centralizadas no cliente HTTP do núcleo, válidas para todos
os coletores:

- respeito a `robots.txt` antes de coletar;
- rate limiting por host (intervalo mínimo entre requisições);
- User-Agent identificável e configurável, com contato;
- timeout por requisição;
- apenas http/https e hosts públicos (recusa de localhost/rede privada);
- 401/403/429 são erros reportados — **sem bypass** de paywall, login,
  CAPTCHA ou bloqueio anti-bot, sem rotação de identidade para fugir de
  limites;
- chaves de API só via variáveis de ambiente, referenciadas por nome;
- sem coleta de dados pessoais sensíveis; minimização de dados pessoais.

## Consequências

- Algumas fontes ficam fora do alcance por desenho — isso é o limite
  funcionando, não um defeito.
- A coleta é defensável perante a fonte: identificável, moderada e
  interrompível a pedido do operador da fonte.

## Atualização 2026-12-17 — SSRF via redirect, faixas recusadas e teto de resposta

Auditoria encontrou que a recusa de host privado só valia para a URL
inicial: `redirect: "follow"` seguia para `localhost`/IP privado sem
revalidar, e a regex de host não cobria várias faixas. Correções
aplicadas (validação compartilhada em
`src/adapters/http/public-host.ts`, usada também pelo coletor browser —
ADR 0004):

- **Redirecionamentos manuais** (máx. 5, configurável): cada `Location`
  é revalidado como URL nova (protocolo, credenciais, host público) e
  reaplica `robots.txt` e rate limiting do novo host.
- **Faixas recusadas ampliadas**: IPv4 não global (0.0.0.0/8, privadas
  RFC 1918, loopback, link-local 169.254.0.0/16 — inclui metadados de
  nuvem —, CGNAT 100.64.0.0/10, documentação, benchmarking, multicast e
  reservadas); IPv6 fora do unicast global `2000::/3` (`::1`, `::`,
  ULA, link-local `fe80::/10`, multicast, NAT64…) e faixas especiais
  dentro dele que embutem IPv4 (Teredo, 6to4) ou não são destino
  público (documentação, benchmarking, ORCHID). IPv4-mapeado é julgado
  pelo IPv4 embutido. Hostnames `localhost`, `*.localhost`, `*.local`,
  `*.internal` e rótulo único também são recusados; formas não
  canônicas de IPv4 (decimal/hex/octal) são normalizadas pelo parser de
  URL antes da checagem. URL com credenciais embutidas é recusada.
- **Teto de tamanho da resposta** (padrão 5 MiB, configurável via
  `maxResponseBytes`): corpo lido em fluxo e abortado ao exceder, com
  erro claro e sem registro parcial. `robots.txt` é lido até 512 KiB
  (prefixo), conforme a RFC 9309.
- **Exceção de teste**: `allowPrivateHosts` permite hosts privados só
  para fixtures locais. É insegura, não é exposta pela CLI e nunca deve
  ser ligada em produção/configuração de fontes reais.

### Limite restante: DNS rebinding

Hostname público que **resolve via DNS** para IP privado não é
detectado: a validação é sobre o literal/hostname da URL, sem resolução
prévia. Resolver antes e conectar no IP validado (pinning) esbarra em
TLS/SNI, virtual hosting e na corrida TOCTOU entre resolução e conexão
— o `fetch` do Node não expõe esse controle de forma simples, e uma
resolução prévia sem pinning daria falsa sensação de segurança. Decisão:
documentar o limite em vez de fingir a proteção. Quem coleta de fontes
não confiáveis numa rede com serviços internos sensíveis deve isolar a
saída (firewall de egress, rede separada, proxy com política própria) —
a salvaguarda do processo não substitui isolamento de rede. Revisitar
se surgir fonte real que exija coletar URL totalmente arbitrária de
terceiros nesse ambiente.
