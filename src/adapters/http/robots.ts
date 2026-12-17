/**
 * Leitura mínima de robots.txt (RFC 9309): grupos por User-Agent e regras
 * Disallow por prefixo de caminho. É uma salvaguarda de respeito à fonte,
 * não uma garantia jurídica — os termos de uso da fonte continuam valendo.
 */

interface RobotsRules {
  disallow: string[];
}

export function parseRobots(text: string, userAgent: string): RobotsRules {
  const agentToken = userAgent.split("/")[0]?.toLowerCase() ?? "";
  const groups: { agents: string[]; disallow: string[] }[] = [];
  let current: { agents: string[]; disallow: string[] } | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const sep = line.indexOf(":");
    if (sep === -1) continue;
    const field = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();

    if (field === "user-agent") {
      if (!current || current.disallow.length > 0) {
        current = { agents: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (field === "disallow" && current && value) {
      current.disallow.push(value);
    }
  }

  const specific = groups.filter((g) => g.agents.includes(agentToken));
  const chosen = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes("*"));
  return { disallow: chosen.flatMap((g) => g.disallow) };
}

export function isAllowed(rules: RobotsRules, path: string): boolean {
  return !rules.disallow.some((prefix) => prefix !== "" && path.startsWith(prefix));
}
