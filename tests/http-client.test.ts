import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createHttpClient,
  DEFAULT_MAX_RESPONSE_BYTES,
  type HttpClientOptions,
} from "../src/adapters/http/fetch-http.js";
import { assertPublicHttpUrl, isPrivateOrReservedHost } from "../src/adapters/http/public-host.js";

/**
 * Salvaguardas do adaptador HTTP (ADR 0003) com fetch injetado — sem rede.
 * Regressões: SSRF via redirecionamento, faixas privadas/reservadas
 * ampliadas e teto de tamanho da resposta.
 */

type Handler = (url: string) => Response;

function clientWith(handler: Handler, options: Partial<HttpClientOptions> = {}) {
  const calls: string[] = [];
  const client = createHttpClient({
    userAgent: "osint-collector-test/0.1",
    minIntervalPerHostMs: 0,
    fetchFn: async (input) => {
      const url = String(input);
      calls.push(url);
      return handler(url);
    },
    ...options,
  });
  return { client, calls };
}

/** robots.txt ausente (404) para qualquer origem; resto pelo handler. */
function withNoRobots(handler: Handler): Handler {
  return (url) =>
    url.endsWith("/robots.txt") ? new Response(null, { status: 404 }) : handler(url);
}

test("hosts privados/locais/reservados são recusados sem tocar a rede", async () => {
  const refused = [
    "http://localhost/admin",
    "http://sub.localhost/admin",
    "http://servidor.local/admin",
    "http://servico.internal/admin",
    "http://intranet/admin",
    "http://127.0.0.1/admin",
    "http://127.5.0.9/admin",
    "http://0.0.0.0/admin",
    "http://0.1.2.3/admin",
    "http://10.0.0.5/admin",
    "http://172.16.0.5/admin",
    "http://172.31.255.1/admin",
    "http://192.168.1.1/admin",
    "http://169.254.169.254/latest/meta-data/",
    "http://169.254.1.1/admin",
    "http://100.64.0.1/admin",
    "http://192.0.2.1/admin",
    "http://198.51.100.1/admin",
    "http://203.0.113.1/admin",
    "http://198.18.0.1/admin",
    "http://224.0.0.1/admin",
    "http://255.255.255.255/admin",
    "http://[::1]/admin",
    "http://[::]/admin",
    "http://[fe80::1]/admin",
    "http://[febf::1]/admin",
    "http://[fd00::1]/admin",
    "http://[fc00::1]/admin",
    "http://[ff02::1]/admin",
    "http://[2001:db8::1]/admin",
    "http://[2002:7f00:1::1]/admin", // 6to4 embutindo 127.0.0.1
    "http://[64:ff9b::a9fe:a9fe]/admin", // NAT64 embutindo 169.254.169.254
    "http://[::ffff:127.0.0.1]/admin", // IPv4-mapeado loopback
    "http://[::ffff:169.254.169.254]/admin",
    // Formas não canônicas de IPv4 (normalizadas pelo parser de URL):
    "http://2130706433/admin", // 127.0.0.1 decimal
    "http://0x7f000001/admin", // 127.0.0.1 hex
    "http://0177.0.0.1/admin", // octal
    "http://127.1/admin",
  ];
  for (const url of refused) {
    const { client, calls } = clientWith(() => new Response("não devia chegar"));
    await assert.rejects(() => client.get(url), /Host privado\/local recusado/, url);
    assert.equal(calls.length, 0, `fetch não devia ser chamado para ${url}`);
  }
});

test("protocolo fora de http/https e credenciais embutidas são recusados", async () => {
  const { client, calls } = clientWith(() => new Response("não devia chegar"));
  await assert.rejects(() => client.get("ftp://exemplo.org/arquivo"), /Protocolo não permitido/);
  await assert.rejects(() => client.get("file:///etc/passwd"), /Protocolo não permitido/);
  await assert.rejects(
    () => client.get("https://usuario:senha@exemplo.org/feed"),
    /credenciais embutidas/,
  );
  assert.equal(calls.length, 0);
});

test("hosts públicos passam, inclusive IPv6 global e IPv4-mapeado público", async () => {
  const { client } = clientWith(withNoRobots(() => new Response("conteúdo")));
  for (const url of [
    "https://exemplo.org/feed.xml",
    "https://sub.dominio.exemplo.org/feed",
    "http://8.8.8.8/feed",
    "http://172.32.0.1/feed", // logo fora de 172.16/12
    "http://[2606:4700:4700::1111]/feed",
    "http://[::ffff:8.8.8.8]/feed",
  ]) {
    const res = await client.get(url);
    assert.equal(res.text, "conteúdo", url);
  }
  assert.equal(isPrivateOrReservedHost("exemplo.org"), false);
  assert.equal(assertPublicHttpUrl("https://exemplo.org/").hostname, "exemplo.org");
});

test("redirect público → privado/local é recusado (SSRF)", async () => {
  for (const location of [
    "http://169.254.169.254/latest/meta-data/",
    "http://localhost:2375/version",
    "http://[::1]/admin",
    "ftp://exemplo.org/arquivo",
    "https://usuario:senha@exemplo.org/feed",
  ]) {
    const { client, calls } = clientWith(
      withNoRobots(
        () => new Response(null, { status: 302, headers: { location } }),
      ),
    );
    await assert.rejects(() => client.get("https://exemplo.org/feed"), /recusad|não permitido/, location);
    // Só robots + a requisição inicial: o destino do redirect nunca é buscado.
    assert.ok(!calls.some((c) => c.includes("169.254") || c.includes("localhost")), location);
  }
});

test("redirect público → público funciona e respeita robots do destino", async () => {
  const robotsByOrigin: Record<string, string> = {
    "https://origem.exemplo.org": "User-agent: *\nAllow: /\n",
    "https://destino.exemplo.org": "User-agent: *\nDisallow: /privado\n",
  };
  const { client, calls } = clientWith((url) => {
    if (url.endsWith("/robots.txt")) {
      const origin = new URL(url).origin;
      return new Response(robotsByOrigin[origin] ?? "", { status: 200 });
    }
    if (url === "https://origem.exemplo.org/feed") {
      return new Response(null, {
        status: 301,
        headers: { location: "https://destino.exemplo.org/feed" },
      });
    }
    if (url === "https://origem.exemplo.org/atalho") {
      return new Response(null, {
        status: 302,
        headers: { location: "https://destino.exemplo.org/privado" },
      });
    }
    return new Response("conteúdo do destino");
  });

  const res = await client.get("https://origem.exemplo.org/feed");
  assert.equal(res.text, "conteúdo do destino");
  // robots.txt foi consultado nas duas origens.
  assert.ok(calls.includes("https://origem.exemplo.org/robots.txt"));
  assert.ok(calls.includes("https://destino.exemplo.org/robots.txt"));

  await assert.rejects(
    () => client.get("https://origem.exemplo.org/atalho"),
    /robots\.txt de https:\/\/destino\.exemplo\.org proíbe/,
  );
});

test("redirect relativo é resolvido e rate limiting reaplica a cada salto", async () => {
  const { client } = clientWith(
    withNoRobots((url) =>
      url.endsWith("/inicio")
        ? new Response(null, { status: 307, headers: { location: "/fim" } })
        : new Response("chegou"),
    ),
    { minIntervalPerHostMs: 60 },
  );
  const started = Date.now();
  const res = await client.get("https://exemplo.org/inicio");
  assert.equal(res.text, "chegou");
  // O segundo salto ao mesmo host esperou o intervalo mínimo.
  assert.ok(Date.now() - started >= 50, `elapsed ${Date.now() - started}ms`);
});

test("cadeia de redirects além do máximo é erro claro", async () => {
  const { client, calls } = clientWith(
    withNoRobots(
      (url) =>
        new Response(null, {
          status: 302,
          headers: { location: `${url}x` },
        }),
    ),
  );
  await assert.rejects(() => client.get("https://exemplo.org/a"), /Redirecionamentos demais \(máx\. 5\)/);
  // 1 requisição inicial + 5 saltos seguidos; o 6º redirect não é seguido.
  assert.equal(calls.filter((c) => !c.endsWith("/robots.txt")).length, 6);
});

test("resposta maior que o teto é abortada com erro claro, sem texto parcial", async () => {
  const big = "x".repeat(10_000);
  const { client } = clientWith(withNoRobots(() => new Response(big)), {
    maxResponseBytes: 1_000,
  });
  await assert.rejects(
    () => client.get("https://exemplo.org/feed"),
    /excede o limite de 1000 bytes.*sem registro parcial/,
  );

  // content-length declarado acima do teto aborta antes de ler o corpo.
  const declared = clientWith(
    withNoRobots(
      () =>
        new Response("curto", {
          headers: { "content-length": "999999" },
        }),
    ),
    { maxResponseBytes: 1_000 },
  );
  await assert.rejects(
    () => declared.client.get("https://exemplo.org/feed"),
    /excede o limite de 1000 bytes \(content-length 999999\)/,
  );

  // Exatamente no teto passa; teto padrão é 5 MiB.
  const exact = clientWith(withNoRobots(() => new Response("x".repeat(1_000))), {
    maxResponseBytes: 1_000,
  });
  assert.equal((await exact.client.get("https://exemplo.org/feed")).text.length, 1_000);
  assert.equal(DEFAULT_MAX_RESPONSE_BYTES, 5 * 1024 * 1024);
  const overDefault = clientWith(
    withNoRobots(() => new Response("x".repeat(DEFAULT_MAX_RESPONSE_BYTES + 1))),
  );
  await assert.rejects(
    () => overDefault.client.get("https://exemplo.org/feed"),
    /excede o limite de 5242880 bytes/,
  );
});

test("corpo em fluxo (chunks) também respeita o teto e decodifica UTF-8 cortado", async () => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode("conteúdo "));
      controller.enqueue(encoder.encode("em partes — çãõ"));
      controller.close();
    },
  });
  const { client } = clientWith(withNoRobots(() => new Response(stream)), {
    maxResponseBytes: 1_000,
  });
  assert.equal(
    (await client.get("https://exemplo.org/feed")).text,
    "conteúdo em partes — çãõ",
  );

  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(encoder.encode("x".repeat(600)));
    },
  });
  const limited = clientWith(withNoRobots(() => new Response(endless)), {
    maxResponseBytes: 1_000,
  });
  await assert.rejects(
    () => limited.client.get("https://exemplo.org/feed"),
    /excede o limite de 1000 bytes/,
  );
});

test("robots.txt gigante é lido só até o prefixo e a regra inicial vale", async () => {
  const robots = `User-agent: *\nDisallow: /privado\n${"# enchimento\n".repeat(60_000)}`;
  const { client } = clientWith((url) =>
    url.endsWith("/robots.txt") ? new Response(robots) : new Response("conteúdo"),
  );
  await assert.rejects(
    () => client.get("https://exemplo.org/privado"),
    /robots\.txt .* proíbe/,
  );
  assert.equal((await client.get("https://exemplo.org/publico")).text, "conteúdo");
});

test("401/403/429 continuam erros reportados, sem bypass", async () => {
  for (const status of [401, 403, 429, 500]) {
    const { client } = clientWith(withNoRobots(() => new Response("erro", { status })));
    await assert.rejects(() => client.get("https://exemplo.org/feed"), new RegExp(String(status)));
  }
});

test("allowPrivateHosts (só testes) permite fixture local, inclusive via redirect", async () => {
  const { client } = clientWith(
    withNoRobots((url) =>
      url.endsWith("/inicio")
        ? new Response(null, { status: 302, headers: { location: "http://127.0.0.1:9/fim" } })
        : new Response("fixture"),
    ),
    { allowPrivateHosts: true },
  );
  assert.equal((await client.get("http://127.0.0.1:9/inicio")).text, "fixture");
  // Protocolo e credenciais continuam recusados mesmo com a opção ligada.
  await assert.rejects(() => client.get("ftp://127.0.0.1/x"), /Protocolo não permitido/);
});

test("opções de limite inválidas são recusadas na criação", () => {
  assert.throws(
    () => createHttpClient({ userAgent: "x", maxResponseBytes: 0 }),
    /maxResponseBytes inválido/,
  );
  assert.throws(
    () => createHttpClient({ userAgent: "x", maxRedirects: -1 }),
    /maxRedirects inválido/,
  );
});
