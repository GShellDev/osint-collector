/**
 * Validação compartilhada de "host público" (ADR 0003), usada pelo adaptador
 * HTTP (URL inicial e cada redirecionamento) e pelo coletor browser (alvo,
 * redirecionamentos e sub-requisições). Centralizar aqui evita que os dois
 * adaptadores divirjam sobre o que é host privado/local.
 *
 * O que é recusado:
 * - protocolos fora de http/https e URL com credenciais embutidas;
 * - hostnames locais/reservados: `localhost`, `*.localhost`, `*.local`
 *   (mDNS), `*.internal` (reservado para uso privado) e nomes sem domínio
 *   (rótulo único, ex.: `http://intranet/`, que só resolvem via rede local);
 * - literais IPv4 em faixas não globais (privadas, loopback, link-local,
 *   CGNAT, documentação, benchmarking, multicast e reservadas — lista em
 *   IPV4_NON_GLOBAL). Formas não canônicas (decimal `2130706433`, hex
 *   `0x7f000001`, octal, `127.1`) são normalizadas pelo parser WHATWG de
 *   `URL` antes desta checagem, então caem na mesma regra;
 * - literais IPv6 fora do unicast global `2000::/3` (loopback `::1`,
 *   unspecified `::`, ULA `fc00::/7`, link-local `fe80::/10`, multicast
 *   `ff00::/8`, NAT64, discard etc.) e, dentro dele, faixas especiais que
 *   embutem IPv4 ou não são destino público (Teredo, 6to4, documentação,
 *   benchmarking, ORCHID). IPv4-mapeado (`::ffff:a.b.c.d`) é julgado pelo
 *   IPv4 embutido.
 *
 * Limite conhecido (documentado no ADR 0003): hostname público que resolve
 * via DNS para IP privado (DNS rebinding) NÃO é detectado aqui — a checagem
 * é sobre o literal/hostname da URL, sem resolução prévia. Quem coleta de
 * fontes não confiáveis em rede com serviços internos sensíveis deve
 * isolar a rede de saída (firewall/egress), não confiar só nesta função.
 */

export interface PublicHostOptions {
  /**
   * INSEGURO — só para testes com fixtures locais. Permite hosts
   * privados/locais, desligando a recusa central do ADR 0003. Nunca usar
   * em produção nem expor via CLI/configuração de fontes.
   */
  allowPrivateHosts?: boolean;
}

/** Faixas IPv4 não globais recusadas: [endereço-base, bits do prefixo]. */
const IPV4_NON_GLOBAL: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8], // "esta rede"/software (inclui 0.0.0.0)
  ["10.0.0.0", 8], // privada RFC 1918
  ["100.64.0.0", 10], // CGNAT / espaço compartilhado RFC 6598
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local (inclui metadados de nuvem 169.254.169.254)
  ["172.16.0.0", 12], // privada RFC 1918
  ["192.0.0.0", 24], // atribuições de protocolo IETF
  ["192.0.2.0", 24], // TEST-NET-1 (documentação)
  ["192.88.99.0", 24], // relay 6to4 (depreciado)
  ["192.168.0.0", 16], // privada RFC 1918
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2 (documentação)
  ["203.0.113.0", 24], // TEST-NET-3 (documentação)
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reservada (inclui 255.255.255.255)
];

/**
 * Faixas IPv6 especiais dentro de 2000::/3 recusadas:
 * [primeiros grupos como prefixo numérico, bits]. Comparação por prefixo
 * sobre os 128 bits.
 */
const IPV6_NON_GLOBAL_IN_GLOBAL_UNICAST: readonly (readonly [bigint, number])[] = [
  [0x2001_0000_0000_0000_0000_0000_0000_0000n, 32], // Teredo (embute IPv4)
  [0x2001_0002_0000_0000_0000_0000_0000_0000n, 48], // benchmarking
  [0x2001_0db8_0000_0000_0000_0000_0000_0000n, 32], // documentação
  [0x2001_0020_0000_0000_0000_0000_0000_0000n, 28], // ORCHIDv2
  [0x2002_0000_0000_0000_0000_0000_0000_0000n, 16], // 6to4 (embute IPv4)
  [0x3fff_0000_0000_0000_0000_0000_0000_0000n, 20], // documentação
];

/** Converte IPv4 pontuado canônico em inteiro de 32 bits; null se inválido. */
function parseIpv4(hostname: string): number | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value >>> 0;
}

function isNonGlobalIpv4(value: number): boolean {
  return IPV4_NON_GLOBAL.some(([base, bits]) => {
    const baseValue = parseIpv4(base) as number;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (value & mask) >>> 0 === (baseValue & mask) >>> 0;
  });
}

/** Converte literal IPv6 (sem colchetes) em BigInt de 128 bits; null se inválido. */
function parseIpv6(hostname: string): bigint | null {
  let rest = hostname.toLowerCase();
  // Cauda IPv4 embutida (ex.: ::ffff:127.0.0.1) vira dois grupos hex.
  const lastColon = rest.lastIndexOf(":");
  if (lastColon !== -1 && rest.includes(".")) {
    const v4 = parseIpv4(rest.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    rest = `${rest.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = rest.split("::");
  if (halves.length > 2) return null;
  const parseGroups = (text: string): number[] | null => {
    if (text === "") return [];
    const groups: number[] = [];
    for (const group of text.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
      groups.push(parseInt(group, 16));
    }
    return groups;
  };
  const head = parseGroups(halves[0]);
  const tail = halves.length === 2 ? parseGroups(halves[1]) : [];
  if (head === null || tail === null) return null;
  let groups: number[];
  if (halves.length === 2) {
    const missing = 8 - head.length - tail.length;
    if (missing < 1) return null;
    groups = [...head, ...Array<number>(missing).fill(0), ...tail];
  } else {
    if (head.length !== 8) return null;
    groups = head;
  }
  let value = 0n;
  for (const group of groups) value = (value << 16n) | BigInt(group);
  return value;
}

function isNonGlobalIpv6(value: bigint): boolean {
  // IPv4-mapeado ::ffff:a.b.c.d — julga pelo IPv4 embutido.
  if (value >> 32n === 0xffffn) {
    return isNonGlobalIpv4(Number(value & 0xffffffffn));
  }
  // Só unicast global 2000::/3 é destino público; o resto (::1, ::,
  // fc00::/7, fe80::/10, ff00::/8, NAT64 64:ff9b::/96, discard 100::/64…)
  // é recusado de uma vez.
  if (value >> 125n !== 0b001n) return true;
  return IPV6_NON_GLOBAL_IN_GLOBAL_UNICAST.some(([base, bits]) => {
    const shift = BigInt(128 - bits);
    return value >> shift === base >> shift;
  });
}

/**
 * O hostname (como devolvido por `URL.hostname`, com colchetes em IPv6)
 * é privado/local/reservado? Hostname público comum devolve false — sem
 * resolver DNS (ver limite de DNS rebinding no topo do arquivo).
 */
export function isPrivateOrReservedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") && host.endsWith("]")) {
    const v6 = parseIpv6(host.slice(1, -1));
    // Literal IPv6 que não parseia não é destino confiável: recusa.
    return v6 === null || isNonGlobalIpv6(v6);
  }
  const v4 = parseIpv4(host);
  if (v4 !== null) return isNonGlobalIpv4(v4);
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  // Rótulo único (sem domínio) só resolve via rede local/search domains.
  if (!host.includes(".")) return true;
  return false;
}

/**
 * Valida a URL de coleta: só http/https, sem credenciais embutidas e com
 * host público (salvo `allowPrivateHosts`, opção insegura de teste).
 * Devolve a URL parseada ou lança erro com o motivo da recusa.
 */
export function assertPublicHttpUrl(url: string, options: PublicHostOptions = {}): URL {
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Protocolo não permitido: ${parsed.protocol} (só http/https)`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(
      "URL com credenciais embutidas recusada — use options.authEnv (nome da variável de ambiente)",
    );
  }
  if (!options.allowPrivateHosts && isPrivateOrReservedHost(parsed.hostname)) {
    throw new Error(`Host privado/local recusado: ${parsed.hostname}`);
  }
  return parsed;
}
