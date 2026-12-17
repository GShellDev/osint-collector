# Coletor `http-json`

Adaptador coletor `http-json` — implementa a porta `CollectorPort` (`src/core/ports.ts`). Registrado em `src/adapters/collectors/index.ts`; sistemas externos registram adaptadores próprios via API (`registerCollector`), ver `docs/ADAPTERS.md`.

Coleta itens de **APIs HTTP JSON públicas**, com mapeamento de campos
configurável. Prefira API oficial a raspar página sempre que existir.

## Opções (`target.options`)

| Opção | Descrição |
|---|---|
| `itemsPath` | Caminho pontilhado até o array de itens (ex.: `data.results`). Sem ele: array na raiz ou objeto único. |
| `fields` | Mapeamento `{ title, url, publishedAt, content }` com caminhos pontilhados dentro do item. Sem ele: nomes comuns (`title`/`name`, `url`/`link` etc.). |
| `authEnv` | Nome da variável de ambiente com a chave; enviada como `Authorization: Bearer <valor>`. |
| `headers` | Cabeçalhos extras não sensíveis. |

```json
{
  "collector": "http-json",
  "url": "https://api.exemplo.org/v1/noticias",
  "options": {
    "itemsPath": "data.results",
    "fields": { "title": "titulo", "url": "link", "publishedAt": "publicado_em", "content": "resumo" },
    "authEnv": "EXEMPLO_API_KEY"
  }
}
```

## Limites e salvaguardas

- A chave nunca vai para o repositório nem para a configuração: só o nome
  da variável. Defina-a no ambiente (`.env` local, fora do Git).
- Respeite a cota da API: 429 encerra a coleta com erro; ajuste a
  frequência em vez de tentar contornar.
- Paginação não é automática nesta fase: configure a URL da página que
  interessa ou evolua o coletor com caso de uso concreto.
