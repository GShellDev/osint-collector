import type { NormalizedRecord } from "../../core/types.js";
import type { RecordSinkPort } from "../../core/ports.js";

export interface WebhookSinkOptions {
  /** URL do sistema receptor (configurada pelo operador; pode ser local). */
  url: string;
  /**
   * Nome da variável de ambiente com o segredo, enviado como
   * "Authorization: Bearer <valor>". O segredo nunca vai para o código
   * nem para a configuração versionada — só o nome da variável.
   */
  authEnv?: string;
  /** Timeout por entrega, em ms. Padrão: 10_000. */
  timeoutMs?: number;
  /** Cabeçalhos extras não sensíveis. */
  headers?: Record<string, string>;
  /** Função fetch injetável (testes). Padrão: fetch global do Node. */
  fetchFn?: typeof fetch;
}

/**
 * Adaptador de saída via webhook (implementa RecordSinkPort): POST JSON de
 * cada registro normalizado para o sistema receptor, que deduplica pelo
 * `id` (este adaptador não tem memória entre execuções). É o destino
 * escolhido pelo operador — por isso hosts locais são aceitos aqui, ao
 * contrário da coleta. Falha de entrega (rede, timeout, HTTP não-2xx) é
 * erro propagado, nunca silenciosa; retry/fila ficam para o receptor ou
 * para uma evolução com gatilho (ver docs/INTEGRATION.md).
 */
export class WebhookSink implements RecordSinkPort {
  constructor(private readonly options: WebhookSinkOptions) {
    const parsed = new URL(options.url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error(`Protocolo de webhook não permitido: ${parsed.protocol} (só http/https)`);
    }
  }

  async knownIds(): Promise<Set<string>> {
    return new Set();
  }

  async append(record: NormalizedRecord): Promise<void> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      ...this.options.headers,
    };
    if (this.options.authEnv) {
      const secret = process.env[this.options.authEnv];
      if (!secret) {
        throw new Error(`Variável de ambiente ${this.options.authEnv} não definida (segredo do webhook)`);
      }
      headers.authorization = `Bearer ${secret}`;
    }
    const fetchFn = this.options.fetchFn ?? fetch;
    const res = await fetchFn(this.options.url, {
      method: "POST",
      headers,
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
    });
    if (!res.ok) {
      throw new Error(`Webhook respondeu HTTP ${res.status} para o registro ${record.id}`);
    }
  }
}
