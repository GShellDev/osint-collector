# Adaptador de armazenamento JSONL

Implementa a porta **`RecordSinkPort`** (`src/core/ports.ts`): acrescenta
cada registro normalizado como uma linha JSON em arquivo local
(padrão da CLI: `data/records.jsonl`, fora do Git). `knownIds()` lê os
`id`s existentes e sustenta a deduplicação entre execuções. Registros
nunca são editados ou apagados (cadeia de custódia, ADR 0002).

Uso programático: `new JsonlStore("data/records.jsonl")` em
`createCollectorSystem({ sinks: [...] })`. Para outro destino
(banco, fila, API), implemente `RecordSinkPort` — guia em
`docs/ADAPTERS.md`.
