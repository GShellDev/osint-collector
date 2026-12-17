# Coletor `web-page`

Adaptador coletor `web-page` — implementa a porta `CollectorPort` (`src/core/ports.ts`). Registrado em `src/adapters/collectors/index.ts`; sistemas externos registram adaptadores próprios via API (`registerCollector`), ver `docs/ADAPTERS.md`.

Coleta **metadados e texto visível** de uma página pública a partir do
HTML cru, sem executar JavaScript: título, description/Open Graph,
canonical, idioma, data de publicação declarada e texto.

## Opções (`target.options`)

| Opção | Descrição |
|---|---|
| `maxContentChars` | Limite do texto armazenado (padrão 50.000). |

```json
{ "collector": "web-page", "url": "https://exemplo.org/pagina-publica" }
```

## Limites

- Conteúdo que só existe após JavaScript não aparece — para isso existe o
  coletor `browser`, mais caro; confirme antes que a página crua não basta.
- Sem login e sem bypass: 401/403 encerram a coleta com erro.
- Extração genérica, sem seletores por site: mudanças de layout afetam
  menos, mas o texto inclui navegação/rodapé da página.
