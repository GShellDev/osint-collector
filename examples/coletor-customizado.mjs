/**
 * Exemplo de adaptador coletor customizado, como um sistema externo
 * escreveria: implementa a porta CollectorPort e usa ctx.http (com as
 * salvaguardas) para qualquer requisição. Sem rede neste exemplo — os
 * itens são fixos para rodar offline.
 *
 * Num sistema externo, o import seria: from "osint-collector"
 */
export const coletorExemplo = {
  name: "exemplo-customizado",
  version: "1.0.0",
  description: "Adaptador de exemplo: itens fixos, sem rede.",
  async *collect(target, _ctx) {
    yield {
      url: target.url,
      title: "Item do adaptador customizado",
      content: "Conteúdo produzido pelo sistema externo, normalizado pelo núcleo.",
      metadata: { origem: "exemplo" },
    };
  },
};
