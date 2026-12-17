# Organização e gestão do repositório

Documento de governança adotado para um projeto privado, mantido por uma pessoa, nesta fase. A regra é manter o mínimo que evita erro irreversível e torna cada etapa revisável; o restante entra quando houver gatilho real.

## Branches e fluxo

- `main`: estado aprovado e estável. Inicialmente contém somente a estrutura de pastas com `.gitkeep`, README de estado e `.gitignore`.
- `development`: integração das etapas aprovadas.
- `feat/*`: uma etapa de implementação por branch, criada a partir de `development`.
- Fluxo: `feat/* -> development -> main`, sempre por pull request, sem merge sem aprovação do mantenedor.
- Branches de etapa já preparadas são cumulativas e devem ser revisadas/mergeadas em ordem: `feat/core-e-coletores`, `feat/adaptadores-e-integracao`, `feat/correcoes-seguranca-p0`. Como cada uma contém a anterior, o diff da seguinte diminui após o merge da anterior em `development`.
- Commits seguem Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`).
- Descrição de PR: somente o objetivo das mudanças; não citar base/referência de origem.

## Proteção recomendada (configuração manual no GitHub)

Aplicar ruleset/proteção em `main` e `development` quando o repositório for criado:

- exigir pull request antes do merge;
- bloquear force-push e exclusão dessas branches;
- exigir resolução das conversas;
- exigir status checks quando o CI existir;
- revisão do CODEOWNER quando houver mais de um mantenedor (hoje seria auto-revisão, sem valor).

Rulesets/proteção e labels não são versionáveis por arquivo neste repositório; são configuração da plataforma e ficam como passo manual do mantenedor. Workflows em `.github/workflows/` também são passo manual nesta fase, porque o app de automação não tem permissão para arquivos de workflow.

## Templates e propriedade

- `.github/ISSUE_TEMPLATE/` — bug, feature e segurança (sem dados sensíveis em issue).
- `.github/pull_request_template.md` — objetivo, mudanças, testes e riscos.
- `.github/CODEOWNERS` — `@Frotas` como responsável inicial.
- `.github/dependabot.yml` — atualizações npm semanais agrupadas, para revisão manual.

## Labels recomendadas

Taxonomia curta, criada manualmente na interface (labels não são definidas por arquivo):

| Grupo | Labels |
|---|---|
| Tipo | `type: bug`, `type: feature`, `type: security`, `type: docs`, `type: refactor`, `type: test` |
| Prioridade | `priority: P0`, `priority: P1`, `priority: P2` |
| Estado | `status: blocked`, `status: needs-decision` |
| Origem | `agent: ai` para itens gerados por agente de IA |

## Issues, discussões e Wiki

- Issues: trabalho acionável, com evidência, proposta e critérios de aceite.
- Discussions: apontamentos e alternativas ainda não acionáveis; categoria específica **Agentes de IA**, com autoria identificada e regra explícita de que discussão não é decisão.
- Wiki oficial do GitHub: espelho de leitura; a fonte de verdade é `docs/` neste repositório.

## Releases

Sem releases enquanto não houver consumidor externo ou versão utilizável fora do desenvolvimento. Quando houver, usar tags SemVer (`v0.1.0`) e notas geradas a partir dos PRs mergeados em `main`.

## Segurança

- Segredos somente em `.env` local ou secrets da plataforma; nunca no repositório.
- `.gitignore` protege `.env*`, mantendo apenas `.env.example`.
- Vulnerabilidade ou dado sensível não vai para issue pública nem discussão; usar `SECURITY.md` quando a etapa correspondente entrar.

## Referências consultadas (2026-12-17)

- GitHub Docs — Best practices for pull requests: https://docs.github.com/en/enterprise-server@3.9/pull-requests/collaborating-with-pull-requests/getting-started/best-practices-for-pull-requests
- GitHub Docs — About code owners: https://docs.github.com/articles/about-codeowners
- Practical Git & GitHub Setup for Real Projects: https://blog.shakiltech.com/practical-github-setup/
