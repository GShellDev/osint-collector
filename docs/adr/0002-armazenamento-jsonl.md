# ADR 0002 — Armazenamento local em JSONL

Data: 2026-12-17 · Status: aceita

## Contexto

Volume inicial baixo, um único operador, nenhuma consulta complexa
prevista. Banco de dados ou servidor agora seria infraestrutura sem uso
que a justifique.

## Decisão

Registros normalizados são acrescentados a um arquivo JSONL local
(`data/records.jsonl`), fora do Git, com deduplicação por `id` estável
(hash de fonte + URL + conteúdo). Registros nunca são editados ou
apagados pelo sistema (cadeia de custódia).

## Gatilhos para evoluir

Migrar para SQLite (primeiro) ou PostgreSQL quando qualquer um ocorrer:

- leitura completa do arquivo para deduplicar ficar perceptivelmente lenta;
- consultas ad-hoc frequentes (por fonte, período, termo);
- mais de um processo coletando em paralelo;
- necessidade de retenção/expiração gerenciada de registros.

## Consequências

- Zero infraestrutura; arquivo inspecionável com ferramentas comuns.
- Sem consultas indexadas nem escrita concorrente — aceito nesta fase.
