import { createHash } from "node:crypto";

/** SHA-256 hex de um texto (UTF-8). */
export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Normaliza espaços para que o hash seja estável entre coletas. */
export function normalizeContent(content: string): string {
  return content.replace(/\s+/g, " ").trim();
}
