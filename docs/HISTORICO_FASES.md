# Histórico da construção (Fases 1 a 8)

Registro cronológico das decisões, entregas, commits, migrações e verificações de cada fase. Commits no repositório `sgs-live/cronograma` (branch `main`); cada push dispara o workflow *Deploy to GitHub Pages*.

| Fase | Tema | Commit | Deploy (Actions) | Migrações aplicadas | Testes SQL |
|---|---|---|---|---|---|
| 1 | Infraestrutura, autenticação e publicação | `5ab41d0` | `50949599779` ✓ | — | — |
| 2 | Autenticação e permissões (banco) | `683c3a6` | `50951249839` ✓ | `…0001_init_gantt` | 63 → 64 casos |
| 3 | Editor Gantt, autosave e compartilhamento | `136603e` (+ `3851f6f` estilo/README) | `50957301398` ✓ e `50957599617` ✓ | `…0002_editors_select_own` | 64 casos |
| 4 | Dashboard: busca, duplicação e gerenciamento | `8e5e8e7` | `51023206195` ✓ | `…0003_duplicate_project` | 17 casos novos |
| 5 | Composições | `45633cc` | `51026727643` ✓ | `…0004_create_composition` | 23 casos novos |
| 6 | Acabamento, testes permanentes e documentação | `608f7ce` | `51028518462` | — | 104 casos reexecutados |
| 7 | Grupos como entidades e cor por progresso | `57c623a` | `51107412858` ✓ | `…0006_add_task_groups` + `…0007_fix_group_unlink` | — |
| 8 | Quadro próprio no formato de referência, com tema escuro | `5b54e64` | pendente | `…0008_gantt_board_views` | — |
| 9 | Modal de detalhes com anotações e refinamento visual do caderno | pendente | pendente | `…0001_add_annotations` | — |
| 10 | Editor de atividade em formato de prancheta | pendente | pendente | — | — |
| 11 | Setor, responsável em etiquetas e filtros do quadro | pendente | pendente | `…0001_add_task_sector` | — |
| 12 | Setor no lugar do responsável das tarefas e etiquetas no quadro | pendente | pendente | `…0002_move_responsible_to_sector` | — |
| 13 | Layout do editor sem rolagem e caixa de descrição solta da margem | pendente | pendente | — | — |
| 14 | Seletor de cor só nas tarefas e descrição em largura total | pendente | pendente | — | — |
| 15 | Cabeçalho em duas linhas e coluna de atividades redesenhada | pendente | pendente | — | — |
| 16 | Modal de detalhes por cima da tela cheia | pendente | pendente | — | — |
| 17 | Navegação por níveis no quadro: foco de mês e de semana | pendente | pendente | — | — |
| 18 | Cronograma aberto na composição: sem chip e com linha de seção | pendente | pendente | — | — |
| 19 | "Mostrar todas" as dependências abre as subtarefas | pendente | pendente | — | — |

## Diagnóstico inicial (antes da Fase 1, somente leitura)

- `E:\Projetos\cronograma`: diretório vazio (confirmado como local de desenvolvimento). O caminho `C:\Users\david\Downloads\Cronograma_MLE_141226.xlsx` do enunciado é um **arquivo** `.xlsx` (17.598 bytes), não um diretório; não foi alterado. Conteúdo lido apenas para diagnóstico: 60 atividades, 10 etapas, 48 com predecessoras referenciando códigos de etapa, período 2025-12-14 a 2027-06-30 (potencial massa de teste/importação futura, não usada).
- Ferramentas: Node v22.15.1, npm 10.9.2, Git 2.49.0, gh 2.106.1, Supabase CLI 2.106.0, Python 3.11.9.
- GitHub: conta ativa `sgs-live` (User); escopos `gist, read:org, repo` (sem `workflow` inicialmente); nenhum repositório de cronograma; `sgs-live/sgs-live.github.io` inexistente (domínio Pages da conta).
- Supabase: 4 projetos visíveis, nenhum vinculado ao diretório e nenhum com tabelas de cronograma: `rdkvvigjmowtvhxqlrnp` (davidpestilli's Project, 219 tabelas, 104 usuários, signup desativado), Projeto Atende (97 usuários), gerenciador-atende-testes (8), gerenciadorchamados (inativo). Auth dos projetos com `site_url = http://localhost:3000` e sem redirects.
- SVAR: `@svar-ui/react-gantt` 2.8.5, licença MIT (núcleo open-source); recursos PRO (auto-agendamento, caminho crítico, baselines, recursos, undo/redo, marcadores verticais...) não necessários.

## Fase 1 — Infraestrutura, autenticação e publicação

**Escopo aprovado pelo usuário:** projeto Supabase `rdkvvigjmowtvhxqlrnp`; criar repositório público `sgs-live/cronograma`; autorizar escopo `workflow`; iniciar a Fase 1 incluindo ajuste das URLs de Auth.

**Entregas:**
- Scaffold Vite 8 + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui (estilo base-nova) + Lucide, com alias `@/*` e `base: '/cronograma/'` (via `VITE_BASE_PATH`).
- Cliente Supabase único, `AuthProvider` (sessão, login, logout, recuperação/redefinição), guards `RequireAuth`/`GuestOnly`, telas de login/recuperação/redefinição, shell com menu do usuário e dashboard inicial.
- Git init, commit inicial, repositório público criado, Pages habilitado (build_type workflow), variáveis `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`, workflow `deploy.yml`.
- Supabase vinculado (`supabase link`); Auth atualizado: `site_url = https://sgs-live.github.io/cronograma/` e `uri_allow_list = https://sgs-live.github.io/cronograma/**, http://localhost:5173/**`; `disable_signup` mantido `true`.

**Decisões e incidentes:**
- Chave `sb_publishable_...` retornada pelo CLI respondia 401 no gateway; adotada a chave `anon` legada (REST/Auth responderam 200/400 esperados). Variável do GitHub inicialmente gravada com BOM via pipe; corrigida com `gh variable set --body`.
- Push inicial rejeitado por falta do escopo `workflow`; resolvido com fluxo de dispositivo `gh auth refresh -h github.com -s workflow` (código de uso único confirmado pelo usuário).
- `tsc` acusou `baseUrl` depreciado no TypeScript 6 (removido; `paths` relativos ao tsconfig funcionam). ESLint: regra `react-refresh/only-export-components` desativada apenas para `src/components/ui/**`.
- Verificação: build/lint ok; preview local 200; endpoint de login respondeu `400 invalid_credentials` para credenciais fictícias; bundle publicado contém URL/rota/textos esperados.
- Commit `5ab41d0`; deploy `50949599779` com sucesso.

## Fase 2 — Autenticação e permissões (banco)

**Escopo:** schema `gantt` com tabelas, funções, gatilhos, RLS; vínculo do projeto; login funcional; perfis; autorização de editores por e-mail; testes de segurança. Conforme solicitado pelo usuário, recuperação/redefinição de senha ficou para o final.

**Entregas:**
- Migração `20261222000001_init_gantt.sql` aplicada transacionalmente pela API de gerenciamento: 8 tabelas, RLS em todas, 24 políticas, funções `SECURITY DEFINER` (helpers de permissão, RPCs `grant/revoke/list_project_editor` e `*_composition_editor`), gatilhos de integridade e de `auth.users`, backfill de 104 perfis, privilégios mínimos.
- Schema `gantt` exposto no PostgREST (`PATCH /postgrest`) + `NOTIFY pgrst, 'reload schema'`.
- Cliente frontend tipado (`Database`, `db.schema='gantt'`); tipos gerados pelo CLI; `services/profiles.ts`; perfil carregado no `AuthProvider` e exibido no shell/dashboard.
- Suíte `phase2_rls_test.sql`: 63 casos iniciais (62 passes + 1 falso negativo do próprio teste — atualização de proprietário tentada por usuário já revogado, bloqueada por RLS antes do gatilho; corrigido para executar como proprietário → 63/63).

**Incidentes/observações:**
- A primeira chamada da migração foi aplicada com sucesso, embora o script de execução tenha reportado erro ao formatar uma resposta vazia; a segunda tentativa falhou em `create table profiles` (já existia) dentro de transação (rollback). Estado do catálogo conferido em seguida.
- Verificação REST com `service_role`: leitura de `gantt.profiles` 200; `anon` bloqueado (`42501 permission denied for schema gantt`).
- Commit `683c3a6`; deploy `50951249839` com sucesso.

## Fase 3 — Editor Gantt, compartilhamento e salvamento automático

**Entregas:**
- Migração `20261222000002_editors_select_own.sql`: políticas para cada usuário ler as próprias autorizações (necessárias ao dashboard “Compartilhados comigo”) → 26 políticas; teste atualizado e ampliado → 64/64.
- `@svar-ui/react-gantt@2.8.5` encapsulado em `features/gantt/svar/`: `GanttAdapter` (props/callbacks, `intercept` de `add-task`/`delete-task`/`update-link`/`add-link`/`update-task`, `on` de eventos, seleção controlada, CSS dinâmico de cores, `highlightTime`) e `mapping.ts` (datas inclusivas ↔ fim exclusivo com `inclusiveEnd`, resumo/marco/tarefa, patch de `update-task`).
- Domínio: `domain/tasks.ts` (subárvore, próxima posição, descendência, ordenação pais-primeiro, `applyMoveTask`, `applyIndentTask`) e `domain/dependencies.ts` (duplicidade e ciclos).
- Serviços: `projects.ts` (listar/obter/criar/atualizar/excluir/papel), `tasks.ts`, `dependencies.ts`, `editors.ts`.
- `SchedulePage`: cabeçalho com papel, editar dados, compartilhar (proprietário), toolbar (nova atividade, subtarefa, editar, excluir, detalhes, zoom), SVAR com grade editável e linha do tempo, dicas, diálogos (`TaskDialog` criar/editar/visualizar com validação, `ProjectFormDialog`, `ShareDialog` com conceder/revogar/listar, confirmação de exclusão).
- `useAutosave`: debounce 800 ms, agrupamento, snapshot, retry, `online`, `beforeunload`, flush no unmount.
- `DashboardPage`: seções Meus / Compartilhados comigo / Demais disponíveis, criar/excluir/abrir.
- Testes de domínio temporários com `tsx` (mapeamento, patch, movimentação, indentação, ciclos) — todos passaram; posteriormente tornados permanentes na Fase 6.

**Incidentes/observações:**
- Lint do React Compiler: `setState` síncrono em efeito no `AuthProvider` (corrigido derivando o perfil pelo id do usuário) e memoização manual de função de busca (simplificada).
- Confirmado no fonte do SVAR: `DataStore.init` preserva rolagem ao receber novas props `tasks`, mas limpa seleção sem `selected`; passamos `selected` controlado. `zoom-scale`: `dir 1` = aproximar, `-1` = afastar (conferido na documentação). Colunas `text`/`datepicker` existem no núcleo.
- Ajustes de layout: `AppShell` ampliado para `max-w-[1440px]`; destaque do dia atual com CSS `.cg-today` (commit `3851f6f`).
- Commits `136603e` e `3851f6f`; deploys `50957301398` e `50957599617` com sucesso.

## Fase 4 — Dashboard

**Entregas:**
- Migração `20261222000003_duplicate_project.sql`: RPC `duplicate_project` (cópia atômica com CTEs de modificação; novos UUIDs; hierarquia e dependências remapeadas; sem herdar editores; proprietário = quem duplicou).
- 17 testes SQL (`phase4_duplicate_project_test.sql`) 17/17; sem resíduos; `anon` bloqueado.
- Serviço `duplicateProject` + tradução de erros; tipos regenerados.
- Dashboard: busca (nome, descrição, proprietário; sem acentos/maiúsculas), data de atualização, duplicar em qualquer card visível (abre a cópia), compartilhar direto no card do proprietário (`ShareDialog`), excluir com confirmação, rótulo “Visualizar” para leitores, estados vazios e de busca sem resultados.
- Lint do React Compiler exigiu remover `useMemo` que retornava função de filtro (busca calculada diretamente).

**Verificação:** build/lint ok; bundle publicado contém os novos textos e `duplicate_project`. Commit `8e5e8e7`; deploy `51023206195`.

## Fase 5 — Composições

**Entregas:**
- Migração `20261222000004_create_composition.sql`: RPC `create_composition` (nome/descrição, ≥ 2 projetos distintos, deduplicação preservando ordem, validação de existência, ordem e paleta de cores). 23 testes SQL (`phase5_composition_test.sql`) 23/23.
- `services/compositions.ts` (listar/obter/criar/atualizar/excluir, vínculos: adicionar/atualizar/remover/ordenar, papel, tradução de erros) e RPCs de editores de composição em `services/editors.ts`; tipos regenerados.
- `compositionMapping.ts` + `CompositionGantt` (adaptador somente leitura): grupos virtuais por cronograma, IDs com namespace, hierarquia interna preservada, dependências apenas internas, cores efetivas (própria ou do cronograma), recolhimento por nó. Verificado por script `tsx` (grupos/ordem, visibilidade, hierarquia, marcos, links, cores, colapso).
- Dashboard: área “Composições” (Minhas / Compartilhadas comigo / Demais disponíveis), “Nova composição” (habilitado com ≥ 2 cronogramas), busca incluindo nomes dos cronogramas participantes, compartilhar/excluir (proprietário), abrir/visualizar.
- `CompositionPage`: cabeçalho com papel, editar dados, compartilhar (proprietário), alerta de modo leitura, visualização integrada com zoom, painel lateral (ordem, cor, visibilidade, remover com mínimo 2, adicionar cronograma, abrir original), ocultação local para leitores, diálogos de criação/compartilhamento/remoção.
- Embed `compositions → composition_projects → projects` validado via PostgREST (200).

**Incidentes:** correção de import ausente (`buildSvarTasks`) e de asserções de CSS no script de verificação; linha inválida removida do teste SQL; commit `45633cc`; deploy `51026727643`.

## Fase 6 — Acabamento, testes permanentes e documentação

**Entregas:**
- **Resiliência:** `ErrorBoundary` global (App) com mensagem amigável e recarga; diálogos com altura máxima e rolagem (`dialog.tsx`); orientação adicional no link inválido de redefinição de senha.
- **Desempenho:** rotas `SchedulePage` e `CompositionPage` em `React.lazy` + `Suspense` no `AppShell`. Resultado do build: bundle inicial caiu de ~1.047 kB (gzip 315,8 kB) + CSS 218 kB para JS inicial ~733 kB (gzip 219,4 kB) + CSS inicial 56,7 kB; chunks lazy: `tasks` ~272 kB (gzip 87,4 kB) + `tasks` CSS ~161,7 kB (gzip 22,3 kB), `SchedulePage` ~30 kB, `CompositionPage` ~18 kB.
- **Usabilidade/responsividade:** estado vazio sobre o Gantt quando o cronograma não tem atividades; “Atualizado em” (maior `updated_at` entre projeto e tarefas) no cabeçalho do editor; ações dos cards com quebra de linha; toolbar/cabeçalhos com wrap; painel de composição vai para baixo em telas menores.
- **Testes permanentes:** `tsx` adicionado como dependência de desenvolvimento; `scripts/check-domain.ts` (8 grupos) executado por `npm test`; script `npm run check` (lint + build + testes).
- **Integridade final:** reexecução das três suítes SQL (64 + 17 + 23 = **104/104**); catálogo: 8 tabelas com RLS, 26 políticas, 15 funções, 0 execuções públicas, 0 grants para `anon`, 104 perfis para 104 usuários (0 ausentes), 0 registros de negócio, 0 FKs inválidas; Auth e `db_schema` conferidos.
- **Documentação:** README reescrito e criados `docs/ARQUITETURA.md`, `docs/BANCO_DE_DADOS.md`, `docs/OPERACAO_E_PUBLICACAO.md` e este histórico.
- **Recuperação de senha:** comportamento do `auth-js` com HashRouter confirmado no código instalado (`parseParametersFromURL` lê `?code=` da query adicionada antes do `#/reset-password`; troca PKCE com `code_verifier` local). Configuração de Auth conferida. A entrega real de e-mail e o clique no link dependem de SMTP/caixa de entrada e ficam para validação manual (ver checklist em OPERACAO_E_PUBLICACAO.md).

**Verificação:** `npm run build`, `npm run lint` e `npm test` passam; commit `608f7ce`; deploy `51028518462` com sucesso; site 200 com os chunks lazy publicados.

## Fase 7 — Grupos como entidades e cor por progresso

**Problema levantado pelo usuário:** o grupo era apenas um texto livre na atividade (`group_name`) e a cor do grupo era deduzida da cor de uma atividade qualquer do grupo; além disso, a barra usava azul (cor de preenchimento padrão do SVAR) na parte concluída.

**Decisões:** o grupo passa a ser entidade de primeira classe (`gantt.task_groups`, com nome e cor definidos em um único lugar); a cor da atividade vem sempre do grupo (sem cor por atividade); na barra, a parte concluída usa a cor do grupo **sólida** e a parte pendente usa a mesma cor **translúcida** (100% sólida, 0% translúcida).

**Entregas:**
- Migração `20261222000006_add_task_groups.sql`: tabela `task_groups`, FK `tasks.group_id`, RLS (4 políticas), gatilhos `sync_task_group` / `clear_tasks_group_on_delete` / `rename_tasks_group`, backfill dos grupos já usados (2 grupos, com as cores que as atividades já tinham) e `duplicate_project` copiando os grupos.
- Migração `20261222000007_fix_group_unlink.sql`: corrigido o gatilho de exclusão de grupo, que re-vinculava as atividades pelo rótulo legado e falhava por violação de chave estrangeira.
- `src/domain/groups.ts` (regras de cor puras), `src/services/groups.ts` (CRUD), `GroupsDialog` (painel de grupos no editor), `TaskDialog` com seletor de grupo e sem cor por atividade, composição usando a cor do grupo de origem.
- Migração aplicada pela API de gerenciamento do Supabase — o `supabase db push` é bloqueado pelo histórico de migrações compartilhado do projeto — e registrada com `supabase migration repair --status applied`.
- Testes de domínio: 15 grupos (`npm test`), lint e build passando.

**Verificação:** commit `57c623a`; deploy `51107412858` com sucesso; site 200 servindo o bundle novo (`index-QtH1TyvT.js`). Aviso não bloqueante de Node 20 nas actions (já registrado no README).

### Correção — arraste das bordas das colunas da grade

**Problema levantado pelo usuário:** ao arrastar para a esquerda a borda direita de "Atividade", "Início" e "Término", a borda arrastada não acompanhava o mouse (era a borda da esquerda que vinha para a direita); só a borda direita de "Grupo" respondia.

**Causa:** no SVAR, a largura que sobra no painel é sempre entregue à coluna marcada com `flexgrow` (o `width` dela vira 1px e o espaço extra vem do flexbox). Com `flexgrow` em "Atividade", no meio da tabela, o arraste apenas fazia a coluna flexível crescer e a borda das colunas à direita dela ficava parada.

**Correção:** a coluna flexível passou a ser a última ("%"), de modo que todas as demais podem ser redimensionadas e a borda arrastada acompanha o arraste. A definição das colunas foi centralizada em `src/features/gantt/svar/columns.ts` (editor e composição), com `hasFlexibleColumnLast` e um teste de regressão (16 grupos em `npm test`) que impede a coluna flexível de voltar para o meio da tabela.

**Verificação:** lint, build e testes passaram; commit `edd64d5`; deploy `51114990508` com sucesso; site 200 servindo `index-COLmxxif.js`. A confirmação visual do arraste depende de login no Supabase e ficou a cargo do usuário.

## Estado final

- Todas as fases planejadas (1 a 9) concluídas e publicadas em `https://sgs-live.github.io/cronograma/`.
- Pontos em aberto/limitações registradas no README (dependências apenas FS na UI; recursos PRO do SVAR não usados; sem testes E2E automatizados com credenciais reais; validação de entrega de e-mail de recuperação dependente do SMTP; duplicação não cobre composições; avisos não bloqueantes de Node 20 nas actions e `EBADENGINE` de dependências de desenvolvimento do ESLint no Node local 22.15).
- A fase 9 agrupou correções do quadro (dimensionamento dinâmico, linha em todas as linhas, chip da tarefa mais grosso, progresso da tarefa refletindo as subtarefas, respiro nas bordas), a correção do salvamento (responsável em branco gravado como `NULL`, atividades e dependências em fases independentes) e o modal de detalhes com anotações.


### Fase 8 (continuação) — Remoção do grupo

**Decisão do usuário:** o sistema de Grupo pode ser descartado, mantendo a cor por tarefa — do front, do banco e do código.

**Entregas:**
- Migração `20261222000009_drop_task_groups.sql`: fixa a cor de cada atividade (a tarefa raiz recebe a cor do grupo a que pertencia, as subtarefas recebem a cor da sua raiz), torna `tasks.color` obrigatória, remove as colunas `tasks.group_id` e `tasks.group_name`, remove a tabela `gantt.task_groups` com seus gatilhos e funções, e reescreve `duplicate_project` sem grupos.
- Código: `src/domain/groups.ts`, `src/services/groups.ts` e o `GroupsDialog` foram removidos; as regras de cor passaram para `src/domain/colors.ts` (paleta, cor neutra, `withAlpha` e o CSS das barras da composição).
- Editor: o painel "Grupos" saiu do topo, o seletor de grupo do diálogo virou **seletor de cor da atividade** e o `TaskDialog` grava `tasks.color`.
- Composição: a cor das atividades vem da própria atividade (sem cor, vale a cor do cronograma).
- Testes de domínio: 23 grupos (`npm test`), lint e build passando.
## Fase 8 — Quadro próprio no formato de referência, com tema escuro

**Problema levantado pelo usuário:** a visão semanal não se parecia com a imagem de referência; foi pedido eliminar as visões diária e mensal e refazer todo o sistema para se parecer com a imagem, **inclusive com o darktheme**, criando um projeto igual ao da imagem, com os mesmos usuários, tarefas e subtarefas.

**Decisões:**
- O editor passa a ter **uma única visualização**, desenhada inteiramente em SVG (`src/features/gantt/board/TimelineBoard.tsx`): coluna de atividades à esquerda (tarefa em negrito, subtarefas recuadas e apagadas) e linha do tempo à direita.
- A escala é de **meses com quatro semanas cada** (W1..W4), como na referência.
- Cada tarefa ocupa uma linha com uma **linha horizontal que atravessa a faixa inteira**, a barra da tarefa por cima e o **responsável** escrito sobre o início da barra; as subtarefas vêm logo abaixo, no **tom claro** da cor da tarefa, com os **elos em cotovelo** ligando as dependências.
- A **cor nasce na tarefa**: a cor explícita da atividade quando existe, senão a cor do grupo, senão a cor neutra; a subtarefa usa o tom claro dessa cor. Na barra, a parte concluída é sólida e a pendente translúcida.
- O tema escuro (azul-marinho) vale para **todo o sistema**: `:root` e `.dark` compartilham a paleta, e o `<html>` nasce com a classe `dark`.
- As visões diária e mensal, o seletor de grau de visualização e os módulos `domain/board.ts`, `gantt/board/BoardChart.tsx` e `gantt/board/ScheduleBoard.tsx` foram removidos.

**Entregas:**
- `src/domain/timeline.ts`: regras puras da linha do tempo — linhas (tarefa e subtarefas), escala em meses com quatro semanas, conversões data↔posição, tom claro da cor e dependências visíveis.
- `src/features/gantt/board/TimelineBoard.tsx`: o quadro (coluna de atividades + SVG com cabeçalho, grade, linha da tarefa, barras e elos), com arrastar, redimensionar, seleção, recolher e criação de dependência.
- `src/index.css`: tema escuro azul-marinho em todo o sistema e os estilos do quadro (`.cg-board*`), com as cores amostradas da imagem de referência.
- Projeto de exemplo **PROJECT MANAGEMENT** criado no banco com as cinco tarefas da imagem (Planning, Packaging, Marketing, Sales, Collect Statistics), os responsáveis (Bob Johnson, Henry Leblanc, Anne Hopkins, Benjamin Otterson, Kathy Gaines), as doze subtarefas, as cores e as sete dependências.
- Testes de domínio: 23 grupos (`npm test`), lint e build passando.

**Verificação:** validado no navegador com login real — o quadro reproduz o desenho de referência (meses, W1..W4, linha da tarefa, responsável sobre a barra, subtarefas claras e elos), o arraste desloca a atividade e salva sozinho (dados de teste revertidos).

### Fase 8 (continuação) — Dimensionamento dinâmico da área do gráfico

**Problema levantado pelo usuário:** o quadro deveria ocupar todo o espaço do viewport (meses preenchendo a largura e linhas preenchendo a altura), com rolagem apenas quando o conteúdo não coubesse. Na primeira implementação, o gráfico "encolhia em laço" até ficar comprimido.

**Diagnóstico:** o contêiner de rolagem (`.cg-board-scroll`) é item flex sem `flex-grow`, então a largura dele **segue a do conteúdo**. Como o quadro mede essa largura para dimensionar os meses, cada medição recalculava uma largura 2 px menor e o gráfico encolhia continuamente (confirmado por medição no navegador: `clientWidth` caindo 6 px a cada 3 quadros).

**Correções e entregas:**
- `src/index.css`: `.cg-board-scroll` com `flex: 1 1 auto` e `min-width: 0` — o contêiner passa a seguir a largura do quadro, e não a do conteúdo, eliminando o laço de medição.
- `src/domain/timeline.ts`: `MAX_VISIBLE_MONTHS` (8 meses), `MAX_VISIBLE_UNITS` (25 linhas, com a tarefa valendo duas e a subtarefa uma), `fitTimelineRows()` (as linhas crescem até preencher a altura e mantêm a referência acima do limite, ativando a rolagem vertical) e `buildTimelineScale()` passou a receber a **largura disponível** (os meses dividem a área equitativamente e a rolagem horizontal aparece acima de 8 meses).
- `src/features/gantt/board/TimelineBoard.tsx`: mede a área real com `ResizeObserver` (`clientWidth`/`clientHeight`, já sem as barras de rolagem) e calcula Internamente as linhas ajustadas e a escala; `SchedulePage` deixou de passar a escala.

**Verificação:** medição no navegador (login real, app local) — largura da área constante entre quadros (sem laço), meses ocupando a largura inteira (242 px cada em 4 meses, com a última coluna encostando na borda) e linhas preenchendo a altura na proporção 2:1 entre tarefa e subtarefa; `npm run check` passa com 27 grupos de teste de domínio.

### Fase 8 (continuação) — Ajustes finos do quadro

**Correções pedidas pelo usuário, comparando com o app de referência:**
- **Linha em todas as linhas:** a linha horizontal que atravessa a faixa era desenhada só nas tarefas; agora é desenhada em todas as linhas (`.cg-row-line`), como no modelo.
- **Chip da tarefa mais grosso:** `TASK_BAR_HEIGHT` passou de 12 px para 16 px (as subtarefas seguem com 9 px).
- **O chip da tarefa acompanha a conclusão das subtarefas:** `computeEffectiveProgress` (novo, em `src/domain/tasks.ts`) calcula o progresso efetivo — uma atividade com subtarefas mostra a média do progresso delas (recursivo) e uma atividade sem subtarefas mostra o próprio. O quadro passa a usar esse valor, então a parte sólida do chip da tarefa acompanha a conclusão das filhas.
- Na mesma rodada: o responsável passou a ser ancorado na barra (distância de 3 px, constante em qualquer altura de linha) e a barra foi repintada em duas camadas (concluída sólida sobre pendente translúcida), corrigindo a regra de cor que havia se perdido.

**Verificação:** medição no navegador — 17 linhas de fundo para 17 linhas do quadro, chips de tarefa com 16 px e de subtarefa com 9 px, e o chip "Bot" do Renajud Restrição com 75% sólido (média das subtarefas 100/100/100/0) e o chip "Extensão" com 83% (100/80/70); `npm run check` passa com 28 grupos de teste de domínio.

## Fase 9 — Modal de detalhes e anotações da atividade

**Problema levantado pelo usuário:** ao clicar em qualquer chip (tarefa ou subtarefa) deve abrir um modal idêntico ao desenho de referência (caderno em espiral), herdando do registro da atividade nome, início, fim, descrição e status da execução, e com anotações como registros próprios (autor, data, texto e menu de três pontinhos para reabrir a edição ou excluir).

**Dúvidas esclarecidas antes de implementar:** o status da execução é **derivado do progresso** (0% não iniciada, 1–99% em andamento, 100% concluída) e **somente o autor** edita ou exclui a própria anotação.

**Entregas:**
- Migração `20261223000001_add_annotations.sql`: tabela `gantt.annotations` (anotações), índice por atividade e data, gatilho de `updated_at` e RLS (leitura por todos os autenticados, criação pelo autor que seja editor do cronograma, edição e exclusão só pelo autor). Aplicada com o CLI (`supabase db push` em uma área temporária que espelha o histórico remoto do projeto compartilhado) e tipos regenerados.
- `src/services/annotations.ts` (leitura/criação/edição/exclusão), `src/types/domain.ts` (`AnnotationRow`, `AnnotationWithAuthor`).
- `src/features/schedules/components/TaskDetailsModal.tsx`: o modal do desenho de referência — espiral à esquerda, ilustração de pena e tinteiro, ícones sólidos próprios (calendário, pessoa, documento, balão, lápis, avião), selo de status e linha do tempo das anotações; salvar, editar ou excluir recarrega a lista sem fechar o modal (soft refresh).
- `src/domain/taskStatus.ts`: `executionStatus` (selo derivado do progresso).
- `TimelineBoard`: clique no chip (sem arrasto) abre o modal; o duplo clique abre a edição no lugar dele.

**Verificação:** no app local (login real) — clique no chip abre o modal com os dados da atividade; anotação gravada com autor, data e avatar, lista atualizada na hora; menu de três pontinhos com "Editar anotação" e "Excluir anotação"; a anotação de teste foi removida ao final. `npm run check` passa com 29 grupos de teste de domínio.

### Fase 9 (continuação) — Refinamento visual com o kit do caderno

**Problema levantado pelo usuário:** o modal precisava da identidade visual de uma página de caderno moderno, e não de um painel administrativo. Foi fornecido o pacote `kit_visual_modal_caderno.zip` com três SVG (`espiral-argola.svg`, `pena-tinteiro.svg`, `textura-papel.svg`).

**Entregas:**
- `public/assets/notebook/` recebeu os três SVG do kit (e o LEIA-ME do pacote).
- `src/index.css`: o modal passou a usar a **textura de papel** como fundo (com a cor-base marfim `#F7F4EC`); a encadernação lateral trocou os traços desenhados em CSS pela **argola metálica** repetida verticalmente (`background-repeat: repeat-y`, proporção original 72×56 preservada); a **pena e o tinteiro** viraram imagem decorativa na coluna à esquerda do conteúdo, com opacidade baixa e `pointer-events: none`; os cartões de anotação ganharam sombra discreta; o overlay aplica `backdrop-filter: blur(5px)`, escurecendo e desfocando o Gantt ao fundo; margens e quebras reorganizam o modal em telas menores.
- `src/features/schedules/components/TaskDetailsModal.tsx`: a ilustração desenhada à mão foi removida em favor do asset do kit (`<img>` com `import.meta.env.BASE_URL`), e os elementos das argolas foram eliminados da marcação.

**Verificação:** no navegador (app local) — os três assets carregam pelo caminho com a base do projeto (`/cronograma/assets/notebook/…`), as argolas ocupam 0–72 px da margem esquerda, a ilustração fica entre 86 e 198 px sem sobrepor o conteúdo (que começa em 210 px) e o selo de status aparece em azul "Em andamento" para a atividade *Planning*, igual ao desenho de referência. `npm run check` passa com 29 grupos de teste de domínio.

**Material de apoio:** `docs/preview-kit-caderno.png` (prévia do modal com o kit aplicado), `docs/comparacao-kit-caderno.png` (referência × modal ajustado) e `docs/comparacao-espiral.png` (argola do kit × argola metálica do modelo).

### Correção — dependências que não eram gravadas (responsável em branco)

**Problema levantado pelo usuário:** no cronograma *Renajud Restrição* não era possível reproduzir as subtarefas conectadas (elos de dependência) que existem no *PROJECT MANAGEMENT*. O quadro mostrava o aviso “Não foi possível salvar — Dados inválidos: verifique datas, nome e progresso da atividade”.

**Diagnóstico:**
- A funcionalidade existe no quadro próprio: a dependência é criada arrastando o círculo branco da ponta da barra até a outra atividade (tipo FS). No *PROJECT MANAGEMENT* os sete elos do exemplo foram semeados junto com o projeto — não foram criados à mão.
- O que impedia a gravação era o salvamento: a atividade era gravada com o responsável **vazio** (`''`), e o banco aceita apenas `NULL` ou um texto de 1 a 200 caracteres (`tasks_responsible_name_check`). O `upsert` era recusado e o ciclo inteiro falhava.
- Como atividades e dependências eram gravadas na mesma rotina (atividades primeiro), uma única atividade inválida impedia a gravação dos elos: o cotovelo aparecia na tela (estado local) e sumia ao recarregar.
- Agravante: o alvo do dropped exigia o pixel exato da barra, o que inviabilizava ligar atividades curtas (poucos dias).

**Correções:**
- `src/domain/responsible.ts` (novo): `normalizeResponsibleName` converte responsável vazio em `NULL`; aplicado no `TaskDialog` e no limite de gravação (`toTaskWrite`).
- `useAutosave`: atividades e dependências passaram a ser gravadas em fases independentes — o erro de uma atividade não bloqueia mais a gravação dos elos; erros de chave estrangeira e de responsável em branco ganharam mensagem própria.
- `src/domain/timeline.ts`: `findLinkTarget` escolhe a linha mais próxima na vertical e aceita o dropped perto da barra (tolerância horizontal), o que permite ligar atividades curtas.
- Testes de domínio: 25 grupos (`npm test`), lint e build passando.

### Ajuste — pontos de dependência apenas quando solicitados

**Problema levantado pelo usuário:** as pequenas bolinhas sobre o chip das atividades (o círculo branco que origina o elo e o ponto redondo que o desfaz) apareciam o tempo todo no quadro, sujando a leitura das barras. A exibição passou a ser **solicitada**, por um botão na linha de botões do quadro, depois do botão “Excluir”.

**Decisão de nomenclatura:** o botão foi batizado **“Dependências”** (ícone de elo), em vez de “Conector”: é o termo que o próprio sistema já usa para os elos e para as ações de criar/excluir dependência, e deixa claro o que o botão habilita. O rótulo pode ser trocado em um único lugar, em `SchedulePage.tsx`.

**Entregas:**
- `TimelineBoard` recebeu a prop `showLinkHandles`: quando ela é falsa, o círculo que origina o elo (`cg-link-create`) e o ponto que o desfaz (`cg-link-handle` e sua área de clique `cg-link-hit`) não são desenhados. Os elos já existentes continuam visíveis — a flag afeta apenas as bolinhas.
- `SchedulePage`: estado `showLinkHandles` (por padrão desligado) e botão **“Dependências”** na barra de ferramentas, depois de “Excluir”, com `aria-pressed` e variante destacada quando ativo. O botão aparece apenas para quem pode editar, porque em modo somente leitura as bolinhas nunca são desenhadas.
- O texto de ajuda no rodapé do quadro passou a explicar que os pontos de dependência aparecem quando “Dependências” está ativo.
- Documentação: README (novo item “Pontos de dependência sob demanda”) e `docs/ARQUITETURA.md` (interações do quadro).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Renderização do quadro conferida no DOM com `renderToStaticMarkup`: sem o botão, 0 círculos de criação e 0 pontos de exclusão (o elo continua desenhado); com o botão, 2 círculos de criação (um por barra), 1 ponto de exclusão e a área de clique correspondente.

### Correção — desmarcar ao clicar no vazio e campo de progresso sem setas

**Problemas levantados pelo usuário:**
1. O contorno branco do chip selecionado só saía ao clicar em outro chip; ao clicar em qualquer ponto vazio do gráfico, a seleção permanecia.
2. A caixa “Progresso (%)” do editor de atividade mostrava as setas de incremento do navegador (spinners), desnecessárias: o percentual é digitado.

**Correções:**
- `TimelineBoard` recebeu a prop `onClearSelection`. O SVG do quadro agora escuta o `pointerdown` e, quando o alvo do clique não pertence a nenhuma atividade (`closest('.cg-bar-group, .cg-link-group')`), chama a limpeza da seleção. Como a barra, o rótulo do responsável, os punhos de redimensionamento e os pontos de elo estão dentro desses grupos, clicar em qualquer peça da atividade continua preservando a seleção.
- O espaço vazio da coluna de atividades (fora das linhas) também desmarca, pelo mesmo caminho.
- `SchedulePage` passa `onClearSelection={() => handleSelectionChange([])}`; com a seleção vazia, “Editar” e “Excluir” voltam a ficar desabilitados.
- `src/index.css`: `input[type='number']` sem as setas de incremento (`-webkit-appearance: none` nos pseudoelementos `spin-button` e `appearance: textfield`), mantendo a validação de `min`/`max` do campo de progresso.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. A desmarcação por clique no vazio não pôde ser exercitada no navegador nesta sessão (o quadro exige login); o critério é o alvo do evento: qualquer elemento fora de `.cg-bar-group`/`.cg-link-group` dispara a limpeza.

### Fase 10 — Editor de atividade em formato de prancheta

**Problema levantado pelo usuário:** o modal “Editar atividade” devia parecer uma **prancheta de planejamento**, combinando com o modal de exibição (estilo caderno): mesmo papel creme e mesmo azul. O redesenho é só de layout e visual: a tecnologia, os nomes dos dados, as validações e o salvamento continuam os mesmos.

**Remoção obrigatória:** o campo “Marco (evento ou entrega pontual, sem duração)” — caixa de seleção, ícone e rótulo — saiu do formulário, sem deixar espaço vazio. O valor de marco já gravado é preservado ao salvar; atividades novas nascem sem marco (o `TaskDraft` continua com `is_milestone`, agora derivado do registro e não de um controle).

**Entregas:**
- `public/assets/prancheta/`: os cinco SVGs do kit (`prendedor.svg`, `lapis.svg`, `fechar.svg`, `subir.svg`, `descer.svg`) mais um `LEIA-ME.txt` com a integração. O formulário **não usa imagem de fundo**: a folha é a cor plana `#f8f5ed`.
- `src/index.css`: nova seção “Prancheta” com todas as medidas do desenho (fundo `#0b1a30`, prancheta `#31517c` de 22 px e 1040 px, folha `#f8f5ed` de 6 px com margens de 18/40 px, cabeçalho com círculo roxo `#6d28d9`, corpo em duas colunas com 40 px de intervalo, campos de 44 px com borda `#b9c0d0` e cantos de 10 px, desabilitados em `#ebe8df`, botão principal `#1d4ed8`, texto `#17233f` e ajuda `#525c70`, descrição pautada a cada 34 px, círculos de cor de 44 px com anel escuro na selecionada) e a coluna única com rolagem interna abaixo de 800 px.
- Fonte **Figtree** (`@fontsource-variable/figtree`) aplicada apenas na folha da prancheta, com `sans-serif` como alternativa.
- `src/features/schedules/components/TaskDialog.tsx`: o formulário passou a ser a própria folha (cabeçalho, duas colunas e rodapé), com o controle deslizante de progresso sincronizado com o campo numérico e o `TaskDraft`, as validações e o `onSubmit` intactos. O diálogo usa as primitivas do Base UI (`Dialog.Root/Portal/Backdrop/Popup/Title/Close`), que trazem foco preso, Esc para fechar e papel de diálogo; o foco inicial vai para o campo Nome.
- Documentação: README (novo item) e `docs/ARQUITETURA.md` (seção do editor em prancheta).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador, com o componente montado numa página temporária e dados fictícios: a prancheta renderiza como no desenho de referência (fundo, prancheta, prendedor, folha, cabeçalho, duas colunas, rodapé); o controle deslizante e o campo numérico trocam de valor nos dois sentidos (40 → 40 e 75 → 75); o erro de validação aparece na folha (“Verifique os dados. Informe o nome da atividade.”); o Esc e o botão de fechar fecham o diálogo; o foco inicial fica no campo Nome; o campo de marco não existe mais no formulário; no modo somente leitura todos os campos ficam desabilitados e o rodapé traz apenas “Fechar”; abaixo de 800 px o corpo vira uma coluna com rolagem dentro da folha. A página de conferência temporária foi removida depois.

### Ajuste — a linha da faixa fica branca quando a atividade está selecionada

**Problema levantado pelo usuário:** ao clicar numa tarefa ou subtarefa, só o chip recebia o contorno branco; a linha inteira ficava sem destaque.

**Correção:**
- A linha horizontal que atravessa a faixa da atividade selecionada passa a ser branca, com o mesmo traço de 2 px do contorno do chip (`.cg-row-line-selected`), correndo ao longo de toda a linha do tempo. A linha é **interrompida na largura do chip**: como a parte pendente da barra é translúcida, a linha branca apareceria por baixo dela e pareceria cortar o chip.
- O nome da atividade na coluna de atividades mantém o fundo translúcido que já existia (sem contorno).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: a linha “Máquinas Virtuais - Provisionamento” aparece com a faixa inteira em branco, com o chip contornado dentro dela. A página de conferência temporária foi removida depois.

### Ajuste — um segundo clique desmarca a atividade

**Problema levantado pelo usuário:** um clique na tarefa selecionava a linha, mas a seleção só saía clicando em outra atividade ou no vazio do gráfico; um segundo clique na mesma tarefa devia retirar a seleção.

**Correção:**
- `TimelineBoard` passou a guardar o último clique em uma atividade (`lastClickRef`) e a comparar com a janela de duplo clique (`DOUBLE_CLICK_MS`, 500 ms). Um segundo clique na mesma atividade, fora dessa janela, desmarca a linha.
- **Na lista de atividades** (linha ou nome), o clique alterna: seleciona, ou desmarca se a atividade já estiver selecionada.
- **No chip**, o segundo clique desmarca e mesmo assim abre a folha de detalhes — abrir a folha é a ação principal do chip e não podia sumir. A desmarcação acontece junto com a abertura da folha (dentro do temporizador de 250 ms), o que preserva o duplo clique: como o duplo clique cancela esse temporizador, ele abre o editor e não desmarca nada.
- Arraste e redimensionamento seguem como antes: o clique só conta quando não houve movimento.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: clique no nome seleciona; segundo clique depois de uma pausa desmarca; duplo clique no nome abre a folha de detalhes e mantém a seleção; primeiro clique no chip seleciona e abre a folha; segundo clique no chip desmarca e abre a folha; duplo clique no chip abre o editor sem desmarcar. A página de conferência temporária foi removida depois.

### Ajuste — cabeçalho da coluna de atividades

**Problema levantado pelo usuário:** o cabeçalho da coluna de atividades mostrava o nome do cronograma (por exemplo, “MLE”). Passou a ser **“Tarefas/Subtarefas”**, centralizado, e **igual em todos os cronogramas**.

**Correção:**
- `TimelineBoard`: a prop `title` (o nome do cronograma) foi removida; o cabeçalho usa a constante `SIDE_HEAD_LABEL`, padrão do quadro e portanto de todos os cronogramas.
- `SchedulePage` deixou de passar o nome do cronograma ao quadro.
- `src/index.css`: `.cg-board-side-head` agora centraliza o texto (`justify-content: center`) e dispensa a caixa alta, exibindo o rótulo como escrito (“Tarefas/Subtarefas”), no mesmo tom dos rótulos de mês da linha do tempo.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: o cabeçalho aparece centralizado com o texto “Tarefas/Subtarefas”. A página de conferência temporária foi removida depois.

### Ajuste — rolagem vertical própria na coluna de atividades

**Problema levantado pelo usuário:** a coluna de atividades precisava de um scroll vertical, independente do scroll do gráfico, com a barra no lado esquerdo da coluna e com o mesmo desenho da barra vertical do quadro.

**Correção:**
- O quadro deixou de rolar na vertical: `.cg-board-scroll` agora rola apenas na horizontal (`overflow-x: auto; overflow-y: hidden`), e a grade ganhou uma linha de altura definida (`grid-template-rows: minmax(0, 1fr)`).
- `.cg-board-side-rows` (novo) é o contêiner de rolagem da coluna de atividades; `.cg-board-rows` (novo) é o das linhas do gráfico. A coluna usa `direction: rtl`, que traz a barra para o lado esquerdo, e as linhas mantêm `direction: ltr` para o conteúdo não inverter.
- As duas rolagens verticais são **independentes**: rolar a coluna de atividades não move o gráfico. Quando o usuário clica numa atividade da coluna, o gráfico é **alinhado** com a posição da coluna (`alignChartToColumn`) — as duas colunas usam a mesma disposição de linhas, então igualar as posições de rolagem põe a atividade escolhida na mesma altura dos dois lados. O caminho inverso também vale: clicar num chip do gráfico **alinha a coluna** com ele (`alignColumnToChart`), sem alterar o que o clique já fazia (selecionar e abrir a folha de detalhes). As linhas-guia de data passaram a ler a rolagem de `.cg-board-rows`.
- O clique no espaço vazio da coluna continua desmarcando a seleção (o novo contêiner trata o clique).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária e 34 linhas: a coluna tem barra própria à esquerda, o gráfico tem a sua à direita, rolar a coluna para 220 px deixou o gráfico parado em 0 (rolagem independente); o clique em “Subtarefa 13” alinhou o gráfico em 220 px, com o nome e a barra do lado do gráfico na mesma altura; e o clique num chip do gráfico alinhou a coluna com o chip (a coluna foi de 220 px para 0, enquanto a folha de detalhes continuava abrindo); as linhas-guia de data continuam apontando as datas certas da barra arrastada. A página de conferência temporária foi removida depois.

### Ajuste — o cabeçalho do cronograma sobe para o cabeçalho do aplicativo

**Problema levantado pelo usuário:** o editor tinha duas linhas no topo (o cabeçalho do aplicativo e a linha de edição do cronograma). A linha de edição foi eliminada e o seu conteúdo subiu para o cabeçalho do aplicativo, com os seguintes arranjos: a seta de voltar à esquerda do ícone do aplicativo; sem o texto “Cronogramas” e sem o chip do papel; o nome do cronograma em edição ao lado da palavra “Cronograma”, com tipografia e layout próprios; e os demais conteúdos (dados e ações) perto do nome do usuário logado.

**Entregas:**
- `src/components/layout/header-slots.tsx` (novo): `HeaderSlotsProvider` com três posições — antes do ícone (`beforeBrand`), depois do nome do aplicativo (`afterTitle`) e antes do menu do usuário (`beforeUser`) — e o hook `useHeaderSlots` que a tela usa para preenchê-las.
- `src/components/layout/AppShell.tsx`: o quadro foi dividido em `AppShell` (com o provedor) e `AppShellFrame` (que consome os slots); o cabeçalho passou a ter a seta, o nome do cronograma, os dados e as ações.
- `src/features/schedules/SchedulePage.tsx`: a linha de edição do cronograma foi removida (com o link “Cronogramas”, o chip do papel e o bloco de dados e ações); o conteúdo agora preenche os slots do cabeçalho.
- `eslint.config.js`: exceção pontual da regra `react-refresh/only-export-components` para o arquivo dos slots (o hook e o provedor dividem o arquivo).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com uma rota temporária que montou o mesmo conteúdo dos slots: a seta aparece à esquerda do ícone, o nome do cronograma fica à direita de “Cronograma” (com divisor, em tipografia menor e apagada) e os dados e as ações ficam perto do usuário logado. A rota e a página de conferência temporárias foram removidas depois.

### Ajuste — área de clique maior nos chips curtos

**Problema levantado pelo usuário:** clicar no chip de uma tarefa de um dia era difícil, porque o chip é minúsculo (poucos pixels). Com a atividade selecionada o clique ficava mais fácil, já que o contorno branco aumentava a área.

**Correção:**
- O **desenho** do chip e a sua **área de clique** passaram a ser elementos separados: a barra desenhada continua fiel às datas, e por cima dela há um retângulo transparente (`.cg-bar-hit`) com no mínimo **18 px** de largura, centrado no chip. É nele que ficam a seleção, o arraste, o duplo clique (folha de caderno) e a dica nativa com o nome da atividade.
- Os **punhos de redimensionamento** das subtarefas passaram a ser proporcionais ao chip (no máximo um terço da barra): num chip de um dia eles cobriam a barra inteira e impediam o clique.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: o chip de um dia foi desenhado com 10 px e a área de clique com 18 px; um clique 7 px ao lado do centro do chip (fora do desenho, dentro da área) selecionou a atividade; um clique 40 px ao lado não selecionou nada. A página de conferência temporária foi removida depois.

### Ajuste — subtarefas fechadas por padrão e botões no cabeçalho da coluna

**Problemas levantados pelo usuário:** ao entrar na aplicação, todas as subtarefas devem vir fechadas (o usuário abre as que quiser); e a caixa “Tarefas/Subtarefas” deve ganhar dois botões — expandir todas e fechar todas — com tooltip no hover.

**Correção:**
- **Padrão fechado:** `SchedulePage` passou a derivar o estado de recolhimento (`collapseChoice`): enquanto o usuário não mexe, vale o padrão (todas as subtarefas fechadas); a escolha dele passa a valer apenas para o cronograma em edição, então trocar de cronograma recomeça fechado. A derivação evita gravar estado em efeito e mantém o botão de abrir/fechar a linha e o de criar subtarefa (que abre o pai) funcionando.
- **Botões no cabeçalho:** `TimelineBoard` ganhou a prop `onSetAllCollapsed` e desenhou, no canto direito do cabeçalho da coluna, os botões **expandir todas** (ícone de desenrolar) e **fechar todas** (ícone de enrolar), com tooltip do sistema. Cada um fica desabilitado quando não há o que expandir ou fechar. O botão usa `render` com um `<button>` nativo para que o atributo `disabled` valha de verdade (o `TooltipTrigger` não repassa o atributo nativo).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: os dois botões aparecem no canto direito do cabeçalho, o tooltip “Expandir todas as subtarefas” aparece no hover, “expandir todas” deixou as três tarefas abertas (seta para baixo) e “fechar todas” as recolheu (seta para a direita), com os estados de desabilitado acompanhando. A página de conferência temporária foi removida depois.

### Ajuste — disposição do cabeçalho da coluna de atividades

**Problemas levantados pelo usuário:** (1) a caixa “Tarefas/Subtarefas” estava apertada, com o título colado nos botões; (2) o título não precisa ficar centralizado — pode ficar à esquerda e usar uma **fonte diferente** da das atividades.

**Correção:**
- A coluna de atividades passou de 264 px para **288 px** (mais espaço para os nomes e para o cabeçalho); a constante `SIDE_COLUMN_WIDTH` do quadro acompanhou, para as linhas-guia de data continuarem alinhadas.
- O cabeçalho virou uma linha flex com o **título à esquerda** e os botões à direita (`justify-content: space-between`), sem o espaço simétrico que mantinha o título no centro.
- O **título usa Figtree** (13 px, peso 600) — a mesma fonte da folha da prancheta —, enquanto as atividades seguem na fonte do sistema (Geist): os dois níveis ficam visualmente distintos.
- Os botões ficaram com 24 px e 4 px de espaço entre eles.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: o título “Tarefas/Subtarefas” aparece alinhado à esquerda na fonte Figtree (contra a Geist dos nomes das atividades), com os botões no canto direito e folga entre os dois. A página de conferência temporária foi removida depois.

### Ajuste — cor de fundo própria para o cabeçalho da coluna

**Problema levantado pelo usuário:** mesmo com a fonte diferente, a caixa do cabeçalho ainda parecia uma das caixas da coluna de atividades; sugeriu uma cor de fundo que a diferenciasse.

**Correção:** o quadro ganhou o token `--cg-surface-raised` (`#1e4a7d`) — um tom acima da superfície da coluna (`#163754`) —, usado no fundo de `.cg-board-side-head`. A caixa do título passa a se ler como uma faixa própria acima da lista.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: a faixa do cabeçalho aparece em tom claramente distinto do resto da coluna. A página de conferência temporária foi removida depois.

### Correção — estados de desabilitado iguais nos dois botões do cabeçalho

**Problema levantado pelo usuário:** com as tarefas expandidas, o ícone de expandir ficava com cor de desativado e o cursor de “não permitido”; com as tarefas fechadas, o ícone de fechar **não** mostrava nenhuma dessas marcas — os dois botões se comportavam de jeito diferente.

**Diagnóstico:** o botão de fechar recebia o atributo `disabled` direto no `TooltipTrigger`, e o Base UI não repassa esse atributo para o botão nativo — então ele nunca ficava desabilitado de verdade (mesmo sem o atributo, o estado desabilitado era o correto).

**Correção:** os dois botões passaram a ser renderizados com `render={<button … disabled={…} />}`, e assim o atributo nativo chega ao DOM: o desabilitado vem com a cor apagada (opacidade 0,4) e o cursor de “não permitido”, igual nos dois casos.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: com as tarefas fechadas, “expandir todas” ficou ativo e “fechar todas” desabilitado (opacidade 0,4 e cursor `not-allowed`); com as tarefas expandidas, o inverso. A página de conferência temporária foi removida depois.

### Ajuste — botão para desligar as linhas de grade

**Problema levantado pelo usuário:** include, ao lado do controle de tela cheia, um botão “Grade” que desliga as linhas de grade do canvas do gráfico — com o rótulo em letras normais quando a grade está ligada e apagadas quando está desligada.

**Correção:**
- `SchedulePage`: estado `showGrid` (ligado por padrão) e o botão “Grade” na barra de ferramentas do quadro, depois do controle de tela cheia (com `aria-pressed` e o rótulo em `text-muted-foreground` quando desligada).
- `TimelineBoard`: nova prop `showGrid`. Com a grade desligada, somem as linhas verticais do canvas (meses e semanas) **e as horizontais das linhas de tarefas/subtarefas**; permanecem a **linha do dia de hoje**, a **linha branca da atividade selecionada**(que segue ligando o nome da coluna de atividades ao chip) e as divisórias do cabeçalho de meses/semanas.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: com a grade ligada, 20 linhas de grade no canvas; desligada, zero linhas de grade e zero linhas horizontais de tarefas, com a linha do dia de hoje e a linha branca da atividade selecionada intactas, e o rótulo do botão apagado. A página de conferência temporária foi removida depois.

### Ajuste — rolagem horizontal só no gráfico, sem laço de medição

**Problemas levantados pelo usuário:**
1. Ao acrescentar o scroll vertical da coluna de atividades, apareceu também um **scroll horizontal na página inteira (viewport)** — desnecessário: a regra do scroll horizontal (quantidade de meses em exibição) vale só para o gráfico.
2. O texto de ajuda no rodapé do quadro foi retirado, e o gráfico e a coluna de atividades devem ocupar o espaço resultante.
3. Ao aplicar a mudança, o **laço antigo de medição da área do gráfico voltou**: o gráfico passou a ter movimento de sanfona (desliava para a esquerda até fechar e recomeçava).

**Correções:**
- **Estrutura:** `.cg-board-inner` passou a ser uma linha flex (coluna de atividades + linha do tempo); a **linha do tempo** é o contêiner de rolagem do gráfico (`overflow: auto`), e a barra horizontal aparece só embaixo dele — nunca no quadro inteiro. A coluna de atividades mantém a sua barra vertical à esquerda. O contêiner `.cg-board-scroll` e o `.cg-board-rows` saíram.
- **Sem laço de medição:** a largura medida vem do **quadro** (`.cg-board-inner`, que ocupa a largura do quadro e não a do conteúdo), e não da linha do tempo — medir o elemento que rola fazia a barra vertical mudar a largura medida, que mudava o conteúdo, que mudava a barra. A barra vertical do gráfico fica sempre reservada (`scrollbar-gutter: stable`, 10 px), o que torna a largura estável.
- **Alturas fixas:** o cabeçalho de meses (`.cg-board-scale`) e o desenho (`.cg-board-canvas`) ganharam `flex: none` — como itens flex da coluna da linha do tempo, o SVG espremia o cabeçalho de 56 px para 1 px e as barras cobriam os rótulos de mês.
- **Texto de rodapé removido:** o parágrafo de ajuda do quadro saiu, e o gráfico e a coluna passam a ocupar a altura restante.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: com 24 meses e 40 linhas, a largura do conteúdo (4788 px), a largura do contêiner (1614 px), a altura e a posição do primeiro mês ficaram constantes em 30 amostras colhidas ao longo de 2,5 s (sem a sanfona); com 3 meses e 6 linhas, o gráfico ocupou toda a largura disponível (1612 px de desenho); a barra horizontal apareceu só embaixo do gráfico e a página inteira não rolou (largura do documento igual à da janela); as linhas-guia de data continuaram alinhadas com a barra arrastada depois da rolagem horizontal. A página de conferência temporária foi removida depois.

### Ajuste — novo comportamento do clique no chip

**Problema levantado pelo usuário:** um clique no chip passa a **alinhar o chip com a coluna de atividades**; **dois cliques consecutivos abrem o modal de página de caderno**; e o **editor não é mais aberto com dois cliques**.

**Correção:**
- `TimelineBoard`: o clique único no chip alinha a coluna (`alignColumnToChart`) e seleciona a atividade, sem abrir modal. O temporizador de 250 ms que abria a folha de detalhes foi removido — não há mais o que adiar.
- O duplo clique no chip passou a chamar `onOpenDetails` (a folha de caderno); a prop `onOpenTask` (editor) saiu do quadro e do `SchedulePage`. O editor continua aberto pelo botão “Editar” da linha de botões.
- O segundo clique fora da janela de duplo clique segue desmarcando a seleção, agora sem abrir nada.
- O duplo clique no nome da coluna e o `Enter` no nome seguem abrindo a folha de caderno.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: clique único no chip selecionou a atividade e não abriu nada (“(nada)” no registro de eventos); duplo clique no chip abriu a folha de caderno e manteve a seleção; segundo clique depois de uma pausa desmarcou sem abrir nada. A página de conferência temporária foi removida depois.

### Ajuste — estado dos botões da grade legível de primeira

**Problema levantado pelo usuário:** o conjunto “Grade” não mostrava de forma intuitiva o que estava ligado. Com tudo ligado, os três botões apareciam como ícones claros sobre o cartão — sem nenhum destaque — e esse conjunto era lido como “tudo desativado”.

**Causa:** o botão ligado usava a variante `secondary` (fundo `#1b3e60`) sobre o cartão (`#163754`): a diferença era quase imperceptível, então ligado e desligado tinham a mesma aparência.

**Correção:** em `GridControls`, o botão **ligado** passou a usar a cor de destaque do aplicativo (`variant="default"` — fundo `#3e9bd4` com o ícone escuro) e o **desligado** ficou com o botão liso (só o contorno) e o ícone apagado (`text-muted-foreground`). Assim, o estado liso da imagem passou a significar **desligado**, e o preenchido significa **ligado** — um estado por botão, visível de longe. As dicas (`title`) agora dizem o que cada botão representa: linhas horizontais (uma por atividade), linhas verticais (separadores de mês) e linhas das semanas (divisórias dentro do mês).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: no padrão (vertical ligada), só o botão das verticais aparece preenchido; com tudo desligado, os três ficam lisos e o das semanas desabilitado (opacidade 0,5), sem nenhuma linha no gráfico além da linha do dia; com tudo ligado, os três ficam preenchidos e o desenho traz 5 linhas de mês, 15 de semana e 3 horizontais. A página de conferência temporária foi removida depois.

### Ajuste — botão para a linha do dia atual

**Problema levantado pelo usuário:** acrescentar um ícone/botão no conjunto “Grade” para controlar a exibição da linha do dia atual, **desmarcada por padrão**.

**Correção:**
- `GridControls`: quarto botão do conjunto, com o ícone do sol (`Sun`), no fim da fila (a linha do dia é independente das outras três). Mesmo linguagem visual dos demais: preenchido quando ligada, liso quando desligada, com `aria-pressed` e a dica “Mostrar/Ocultar a linha do dia atual”.
- `SchedulePage`: estado `showTodayLine`, **ligado = false** por padrão.
- `TimelineBoard`: nova prop `showTodayLine`; a marca tracejada do dia (`cg-today-line`) só é desenhada quando ela está ligada. Antes ela aparecia sempre, junto com as demais linhas do canvas.

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: no padrão, nenhuma linha do dia no desenho (só as 5 de mês) e o botão do sol liso; ao clicar, a linha tracejada aparece (traço âmbar `#f4bc4f`) e o botão fica preenchido. A página de conferência temporária foi removida depois.



### Ajuste — o controle de grade vira um conjunto de botões

**Problema levantado pelo usuário:** o botão “Grade” (ao lado do controle de tela cheia) ligava e desligava todas as linhas de uma vez. “Grade” passou a ser o **nome de um conjunto de botões**, como “Tela cheia”, com uma divisória separando os dois conjuntos; os botões ficaram **só de ícones**, e passaram a ser três: **linhas horizontais**, **linhas verticais** e **semanas**. As semanas acompanham as verticais: com as verticais desligadas, só as linhas de separação dos meses aparecem, o botão das semanas fica desabilitado e, ao desligar as verticais, as semanas se desligam junto. Por padrão: horizontais desligadas, vertical ligada e semanas desligadas.

**Correção:**
- `src/features/schedules/components/GridControls.tsx` (novo): o conjunto “Grade” — rótulo + três botões de ícone (`Rows3`, `Columns3`, `CalendarDays`), com `aria-pressed` e o estado no estilo (ligado = `secondary`, desligado = `outline`). A regra das semanas mora aqui: sem as linhas verticais o botão das semanas é **desabilitado**, e desligar as verticais desliga as semanas.
- `SchedulePage`: o estado `showGrid` virou três estados — `showRowLines` (horizontal, **desligado** por padrão), `showColumnLines` (vertical, **ligado**) e `showWeekLines` (semanas, **desligado**) — e o botão “Grade” foi trocado pelo componente, depois de uma divisória (`h-6 w-px bg-border`) que separa o conjunto do controle de tela cheia.
- `TimelineBoard`: a prop `showGrid` virou três (`showRowLines`, `showColumnLines`, `showWeekLines`). As linhas verticais de mês dependem das verticais, as divisórias das semanas dependem das verticais **e** das semanas, e as linhas horizontais das atividades dependem das horizontais (a linha branca da atividade selecionada continua sempre).

**Verificação:** `npm run check` (lint + build + 30 grupos de teste de domínio) passa. Conferido no navegador com o quadro montado numa página temporária: no estado padrão, 5 linhas de mês, 0 linhas de semana e 0 linhas horizontais de atividade (com a linha do dia de hoje intacta); ao ligar as semanas, 15 linhas de semana; ao desligar as verticais, 0 linhas de mês e de semana e o botão das semanas desabilitado; ao ligar as horizontais, 3 linhas de atividade; ao religar as verticais, o botão das semanas voltou a ficar habilitado (e desligado). A página de conferência temporária foi removida depois.

## Fase 11 — Setor, responsável em etiquetas e filtros do quadro

**Escopo:** criar o campo "Setor" no editor e transformar o "Responsável" em etiquetas; os dois passam a alimentar filtros na linha de controles do cronograma.

**Entregas:**
- Banco: migração `20261227000001_add_task_sector.sql` (coluna `tasks.sector_name`, limite do responsável de 200 para 500 caracteres — os dois campos aceitam várias etiquetas — e `duplicate_project` copiando o setor). Aplicada pelo procedimento do CLI com área temporária espelhando o histórico remoto (404 versões): o plano listou só a migração nova. Tipos regerados: o arquivo versionado (`supabase gen types`) bate byte a byte com o que estava no repositório.
- Domínio: `src/domain/labels.ts` (etiquetas: divisão do texto em nomes, junção, normalização, chave de comparação sem caixa nem acento) e `src/domain/filters.ts` (nomes cadastrados, correspondência das atividades, ids visíveis e o recorte em cascata das opções).
- Editor: `NameChipField` — "Setor" e "Responsável" viram etiquetas; o nome nasce no próprio campo, fechando com ponto e vírgula (Enter também), com autocompletar dos nomes já cadastrados no cronograma. No quadro, o rótulo do responsável continua separado por vírgula.
- Quadro: `FilterSelect` na linha de controles, antes do botão "Dependências" — "Setor" e "Responsável", com vários nomes marcados por filtro. O quadro mostra só as atividades que passam pelo filtro; a atividade cujo pai ficou de fora sobe de nível, e um grupo recolhido com descendente marcado é aberto.
- Cascata: com um setor marcado, a lista de responsáveis traz só quem aparece com ele em alguma atividade (e o inverso vale para o filtro de setor).
- Modal de detalhes: o "Setor" aparece ao lado do "Responsável".

**Decisões e observações:**
- **Onde fica o cadastro dos nomes:** no próprio cronograma — nasce das etiquetas usadas pelas atividades dele. Não há tabela nova: os nomes são derivados das atividades, o que evita um cadastro paralelo para manter em sincronia.
- **Semântica do filtro:** cada filtro olha o seu campo (Setor → campo Setor, Responsável → campo Responsável) e, marcados os dois, a atividade precisa atender aos dois. A leitura é a interseção, o que combina com a cascata: o recorte das opções garante que a combinação escolhida sempre tem resultado.
- **Vírgula na leitura:** as atividades antigas guardavam os responsáveis separados por vírgula ("SGS, SPI, STI 1, Presidência"). A leitura aceita os dois separadores, então elas viram quatro etiquetas na primeira edição — o quadro continua mostrando os nomes como antes. O texto gravado passa a usar ponto e vírgula.
- **Limite de tamanho:** o check do banco (200 caracteres) não comportava várias etiquetas; subiu para 500 nos dois campos, com validação no formulário e no autosave (`normalizeNames`).

**Verificação:** `npm run check` passa (lint + build + 51 grupos de teste de domínio, com 5 grupos novos: etiquetas, normalização, opções do filtro, correspondência e recorte em cascata, e linhas do quadro com filtro). Conferido no navegador no cronograma MLE: o campo "Setor" aparece antes do "Responsável"; o "Responsável" abriu com as quatro etiquetas (SGS, SPI, STI 1, Presidência); digitar "Engenharia" e fechar com ";" virou etiqueta; o filtro "Setor" passou a listar "Engenharia"; ao marcar o setor, o quadro mostrou só a atividade correspondente e a lista de responsáveis ficou restrita aos quatro que trabalham com ele. O dado de teste foi removido depois (a atividade voltou sem setor).

## Fase 12 — Setores no lugar dos responsáveis das tarefas e etiquetas no quadro

**Problema levantado pelo usuário:** os nomes que estavam preenchidos como "Responsável" das atividades eram, na verdade, **setores**; e no quadro o que aparecia sobre a barra da tarefa era o responsável, quando o que interessa ali é o setor.

**Entregas:**
- Banco: migração `20261227000002_move_responsible_to_sector.sql` — nas atividades de raiz (`parent_id` nulo), o texto de "Responsável" passa para `sector_name` e o responsável fica vazio; as subtarefas mantêm o seu responsável. A ordem dos nomes é preservada e o texto passa a usar ponto e vírgula. A migração foi simulada em JS sobre os dados reais antes de ser aplicada (21 atividades de raiz nos três cronogramas) e entrou pelo procedimento do CLI, com o plano listando só ela.
- Domínio: `filters.ts` reescrito em torno da **atividade** — contexto (raiz + subtarefas), setor lido da raiz e responsável lido de cada atividade, `groupsToExpand` (os grupos que o filtro de responsável abre) e a cascata por atividade.
- Quadro: as etiquetas dos setores substituem o rótulo de texto sobre a barra — pílulas discretas na cor da atividade, centralizadas sobre o chip e presas à borda visível quando a barra sai da tela.
- Modal de detalhes: o "Setor" passa a mostrar o setor da atividade.

**Decisões e observações:**
- **Setor é da atividade, responsável é de cada subtarefa.** Depois da migração os dois campos não se encontram na mesma linha: o filtro de setor alcança a atividade inteira e o de responsável alcança a atividade que tem o nome. Por isso a correspondência — e a cascata — passaram para o nível da atividade.
- **O filtro não mexe no recolhimento.** Com o filtro de setor, a atividade aparece fechada, como o usuário deixou; com o de responsável, o grupo que tem a subtarefa marcada é aberto, senão a atividade que respondeu ao filtro ficaria escondida dentro do resumo fechado.
- **Etiqueta centralizada com limite:** as etiquetas ficam no meio do chip, mas quando a barra ultrapassa a borda visível da linha do tempo, o grupo entra pela borda em vez de sumir fora da tela.

**Verificação:** `npm run check` passa (lint + build + 54 grupos de teste de domínio, com 3 grupos novos: setor por atividade, responsável por subtarefa e a cascata por atividade). Conferido no navegador no cronograma MLE: as dez atividades mostram os setores como etiquetas centradas sobre a barra (ex.: SGS, SPI, STI 1, Presidência em "Requisitos"); o filtro de Setor lista os setores das atividades e, com "SGS" marcado, o quadro mostra só as atividades do setor; a lista de responsáveis se restringe aos responsáveis dessas atividades; com "Karina" marcado também, aparecem só as subtarefas dela — com o grupo aberto — e a atividade que as contém.

## Fase 13 — Editor sem rolagem e caixa de descrição solta da margem

**Problema levantado pelo usuário:** com a entrada de "Setor" e "Responsável", o modal da folha de caderno passou a ter rolagem vertical (os acréscimos ultrapassaram a viewport). E a caixa de descrição ficou colada na borda inferior da folha.

**Correções:**
- **A prancheta ocupa a altura disponível** (`height: calc(100dvh - 24px)`, com o popup com 12 px de margem) e a folha cresce com o conteúdo; a caixa da descrição é a parte que absorve a sobra (`flex: 1`), com piso de duas linhas pautadas.
- **Ritmo vertical mais compacto:** gaps das colunas (18 → 12 px e 22 → 15 px), gaps da folha (20 → 14 px), entrelinha das colunas (40 → 32 px), padding da folha (28/36/20 → 20/32/14 px), padding do rodapé (16 → 12 px) e a prancheta (40/18/18 → 34/16/14 px).
- **Posição no grupo na linha de ordem:** o bloco próprio (rótulo, número, explicação) virou o indicador "1 de 10" ao lado dos botões Subir/Descer — a mesma informação, sem gastar uma linha inteira.
- **Caixa de descrição solta da margem:** o campo da descrição tem folga inferior e termina acima do rodapé, com a linha divisória e as ações visíveis embaixo.
- **Placeholder das etiquetas:** com etiquetas já escolhidas, o campo mostra "Mais um nome" (o texto antigo era cortado); a dica do ponto e vírgula fica na ajuda do campo.
- **Telas estreitas:** abaixo de 800 px a prancheta volta a crescer com o conteúdo e a rolagem fica no popup, como antes.

**Verificação:** `npm run check` passa (lint + build + 54 grupos de teste de domínio). Conferido no navegador: no modo de edição a folha mede 839 px com 839 px de conteúdo (sem rolagem) e a descrição ocupa 157 px; no modo de criação, 213 px; o conteúdo fixo cabe a partir de 758 px de viewport.

## Fase 14 — Seletor de cor só nas tarefas e descrição em largura total

**Problema levantado pelo usuário:** só a tarefa de raiz determina a cor (a subtarefa usa o tom claro dela), mas o seletor de cor aparecia em toda subtarefa, sem utilidade. E a Descrição, espremida na metade da folha, tinha pouca área útil.

**Correções:**
- **Seletor de cor só na atividade de raiz:** o bloco some quando a atividade tem pai e no lugar dele fica um aviso curto — “Esta é uma subtarefa: a cor vem da atividade pai, no tom claro dela.”. O controle acompanha o campo “Atividade pai”: promover a subtarefa a raiz traz o seletor de volta (e rebaixar a raiz o troca pelo aviso). A cor gravada não muda: a subtarefa continua com a cor que o quadro não usa.
- **Descrição em largura total:** a grade do corpo passou a ter duas linhas — as duas colunas e, embaixo, a Descrição ocupando a largura toda (944 px) e a altura que sobrar. Antes ela dividia a coluna esquerda com o resto do formulário (456 px de largura).
- **Ritmo mais apertado:** gaps das colunas (12 → 10 px e 15 → 12 px) e das amostras de cor (14/18 → 10/16 px, com menos padding).

**Verificação:** `npm run check` passa (lint + build + 54 grupos de teste de domínio). Conferido no navegador no MLE: na tarefa de raiz o seletor de cor aparece (14 amostras) e a Descrição mede 944 × 119 px; na subtarefa o seletor não aparece (só o aviso) e a Descrição mede 944 × 161 px — nos dois casos sem rolagem.

## Fase 15 — Cabeçalho em duas linhas e coluna de atividades redesenhada

**Escopo:** redesenhar o cabeçalho do editor (linha 1 = informação do cronograma, linha 2 = barra de ferramentas) e a coluna "Tarefas/Subtarefas", com atenção máxima ao alinhamento da zona "APÓS" e dos botões de expandir/recolher.

**Linha 1 — informação do cronograma:**
- À esquerda: a seta de voltar, o **nome do cronograma em destaque** (que substitui a marca "Cronograma" — ela continua nas demais telas) e o status de salvamento com a data.
- À direita: Descrição, Editar dados, **Compartilhar** (único botão em destaque) e o usuário logado — avatar, nome e o rótulo "Proprietário", só quando o usuário é o dono.

**Linha 2 — barra de ferramentas:**
- *Criar e editar*: "Nova atividade" (principal) e "Subtarefa" (só com uma **tarefa** selecionada); o **grupo da seleção** mostra o número (quando há) e o nome do item escolhido, com "Editar" e "Excluir" (ícone com dica). Sem seleção, o grupo mostra "Nenhuma atividade selecionada" e desativa Subtarefa, Editar e Excluir. A confirmação de exclusão existente foi mantida.
- *Filtrar*: "Setor" e "Responsável" com **caixas de seleção** e contador de marcados; "Limpar filtros" só aparece quando há algo marcado; a lista fecha ao clicar fora ou apertar Esc.
- *Visualizar* (à direita): "Dependências" (desligado por padrão; ligado, mostra a cadeia da atividade selecionada), "Mostrar todas" (só aparece com "Dependências" ligado, e é desligada junto), "Hoje" (ícone de **linha vertical**, no lugar do sol), os três botões da grade e **um único botão de tela cheia** — as duas lupas de zoom saíram.

**Coluna de atividades:**
- O cabeçalho tem **três zonas**: o título, o vão livre com o par de botões (expandir/recolher, que saíram da barra de ferramentas) e a zona "APÓS".
- O par de botões fica **centrado no vão livre**, com 33 px de folga do título e da zona "APÓS" (o mínimo pedido é 24 px); cada um fica desabilitado quando não há o que fazer.
- O "APÓS" é centralizado exatamente sobre as etiquetas: a zona tem a mesma largura fixa das linhas (`--cg-after-width`), com a mesma divisoria e o mesmo recuo, e o texto do cabeçalho divide a mesma caixa de conteúdo.
- O cabeçalho passou a rolar **junto** com as linhas (preso no topo, dentro do contêiner de rolagem): antes ele ficava fora e a barra de rolagem o deslocava da zona das etiquetas.

**Verificação:** `npm run check` passa (lint + build + 54 grupos de teste de domínio). No navegador (MLE): o "APÓS" e as etiquetas coincidem (centro 344 px contra 345 px, com uma e com duas etiquetas — "6" e "8" — na mesma linha, sem aumentar a altura da linha); com a coluna rolada, o cabeçalho acompanha (a largura divide com a barra); o par de botões fica no vão livre sem tocar nos vizinhos; o grupo da seleção mostra número e nome; "Editar" abre o editor e "Excluir" abre a confirmação; o filtro abre com caixas de seleção, mostra o contador e o "Limpar filtros", e o Esc fecha a lista; "Hoje" liga a linha do dia; a tela cheia entra e sai. Larguras 1920, 1366 e 1024 px conferidas: nada se sobrepõe nem sai da tela (em 1024 os rótulos dos filtros viram só ícone e a barra quebra em duas linhas).

## Fase 16 — Modal de detalhes por cima da tela cheia

**Problema levantado pelo usuário:** com a tela cheia ligada pelo botão, o duplo clique sobre um chip (a folha de caderno) não abria o modal — ele aparecia **por trás** do quadro em tela cheia.

**Causa:** o pedido de tela cheia nativa ia para o **quadro** (`containerRef`). Na tela cheia nativa, o navegador só pinta o elemento em tela cheia: os modais são montados no corpo da página (portal) e, fora daquele elemento, deixavam de ser pintados.

**Correção:** o pedido de tela cheia nativa passa a ser feito no **documento inteiro** (`document.documentElement`). Assim o corpo da página — e os modais montados nele — continuam dentro do elemento em tela cheia, e o modal aparece por cima do quadro. O overlay fixo (`fixed inset-0 z-50`) continua escondendo o cabeçalho do aplicativo, e os modais (`z-index: 60`) ficam acima dele; quando o navegador recusa a tela cheia nativa, o overlay sozinho mantém o efeito visual.

**Verificação:** `npm run check` passa. No navegador, com a tela cheia ligada (o ambiente de teste recusa a tela cheia nativa — `TypeError: not granted` — e fica no overlay), o duplo clique no chip abre o modal de detalhes **por cima** do quadro: o elemento no centro do modal é o próprio modal (`.tdm-body`), e não o overlay.

## Fase 17 — Navegação por níveis no quadro: foco de mês e de semana

**Pedido do usuário:** o mês do cabeçalho passa a ser clicável; ao clicar, aquele mês ocupa o canvas inteiro, com uma animação de velocidade moderada, e só as atividades que se enquadram nas semanas daquele mês ficam visíveis (as que começam antes do mês ou terminam depois continuam clicáveis, selecionáveis e arrastáveis). Depois, o mesmo para a semana: clicar numa semana (W1..W4) abre os sete dias que a compõem, de domingo a sábado, tanto na visualização de meses quanto na de mês.

**Decisões do usuário:** as semanas continuam sendo os quatro blocos (W1..W4) que o mês já traz, e não passam a ser semanas de calendário no cabeçalho; a semana aberta é a de calendário (domingo a sábado) que contém o primeiro dia do bloco. Não há zoom de um único dia — a semana é o nível mais fundo.

**Entregas:**
- **Domínio** (`src/domain/timeline.ts`): `TimelineWindow` (níveis `months`, `month`, `week`), `TimelineCamera` e `timelineCamera` (o pedaço da base projetado no canvas, com o fator de escala e o recorte), `cameraBetween` (a interpolação que anima qualquer troca de nível), `buildTimelineSlots` (os rótulos do cabeçalho: meses, semanas e dias), `rowsInWindow` (as atividades que atravessam a janela), `xInCamera` (a data no conteúdo, já cortada nas bordas) e `calendarWeekOf` (a semana de domingo a sábado).
- **Correção do off-by-one dos blocos W1..W4:** as divisórias dos quatro blocos saem agora das mesmas contas que desenham as colunas (`monthBlockEdges`), em vez de uma conta separada. Antes, o dia 8 de um mês de 31 dias caía num bloco que não o continha, e a composição (que encaixa as barras nas fronteiras das semanas) desenhava a atividade **7 dias antes** do início real. O mesmo bug atingia o dia 23 dos meses de 30 dias.
- **Quadro** (`TimelineBoard.tsx`): a pilha de janelas (o caminho de volta), a animação da câmera (450 ms, `easeInOutCubic`, instantânea com `prefers-reduced-motion`), o cabeçalho genérico por nível (o mês e as semanas como botões; os sete dias da semana como rótulos), o filtro das atividades com a re-fluxão vertical, o recorte das barras nas bordas da janela e a navegação entre semanas (◀ ▶).
- **Estilo** (`src/index.css`): os rótulos do cabeçalho viraram botões (com estado de foco e de passar o mouse), o contexto do nível e a navegação entre semanas.

**Ajuste pedido depois:** ao entrar na visão de um mês (ou de uma semana), as divisórias das semanas se ligam sozinhas, com o botão da grade já pressionado; na linha do tempo inteira, as divisórias continuam sendo só as dos meses. O quadro avisa a página da mudança de nível (`onLevelChange`) e a página liga o botão — quem clicar nele para retirar as divisórias, elas saem e ficam fora até a próxima entrada no mês ou na semana. Um segundo ajuste: ao voltar para a linha do tempo (Esc), as divisórias das semanas se desligam de novo, junto com o botão.

**Verificação:** `npm run check` passa (lint + build + 59 grupos de teste de domínio, com casos novos para os blocos nos meses de 28/29/30/31 dias, a semana de calendário, a câmera em cada nível, o filtro da janela e os rótulos do cabeçalho). No navegador (quadro com dados de teste): clicar em abril leva o mês ao canvas e deixa só as atividades de abril, com as barras cortadas nas bordas; clicar em W1 abre a semana de 29/03 a 04/04 com os sete dias de domingo a sábado e só as atividades que a atravessam; as setas percorrem as semanas; o Esc volta um nível por vez, do nível mais fundo ao mais raso.

## Fase 18 — Cronograma aberto na composição: sem chip e com linha de seção

**Pedido do usuário:** na composição, quando um cronograma está aberto (as atividades dele estão na tela), a linha do nome dele deve ser diferente de quando está fechada: o chip do cronograma não deve ser desenhado (só os chips de tarefa e subtarefa), a linha onde ele ficaria deve ter uma coloração diferente indicando a divisão, e o nome do cronograma, na coluna de atividades, deve ter fonte e coloração diferentes, para indicar cronogramas diferentes.

**Entregas:**
- **Quadro** (`TimelineBoard.tsx`): a nova propriedade `groupIds` diz quais linhas são agrupamentos (na composição, os cronogramas). Um agrupamento **aberto** (isto é, não recolhido) não desenha o seu chip, e a linha dele vira uma divisória: uma faixa com a cor do cronograma e o fio no topo, no lugar do chip. Na coluna de atividades, o nome do agrupamento aberto ganha a cor do cronograma, a fonte de seção (maiúscula, semibold, espaçada) e o marcador na borda esquerda.
- **Composição** (`CompositionPage.tsx`): as raízes do conjunto são os cronogramas e são passadas ao quadro como `groupIds`.
- **Estilo** (`src/index.css`): a fonte de seção do nome do cronograma aberto.

**Verificação:** `npm run check` passa. No navegador (composição com dois cronogramas, um aberto e outro fechado): o cronograma aberto não tem chip e mostra a faixa e o fio na cor dele, com o nome na mesma cor; o fechado continua com o chip de resumo e o nome comum. Abrindo o segundo, os dois ficam com a marca da sua cor, e só os chips das atividades permanecem no canvas.

**Duas correções depois de entregue:** (1) ao clicar na linha do cronograma aberto, sobrava um pedaço da linha branca da seleção — sem chip para ancorá-la, ela ficava solta no vazio: a linha branca não é mais desenhada na linha do cronograma aberto. (2) clicar num chip não alinhava a coluna de atividades quando ela estava desencontrada: o alinhamento vivia no fim do arraste, e o quadro somente leitura não inicia arraste. Agora o alinhamento acontece no próprio clique, e vale para a composição e para o cronograma específico.

## Fase 19 — "Mostrar todas" as dependências abre as subtarefas

**Problema levantado pelo usuário:** com as dependências ligadas e o botão **Mostrar todas** acionado, mas com as subtarefas fechadas, as linhas de dependência saíam embaralhadas (um novelo em cima da linha do agrupamento).

**Causa:** os vínculos vivem entre as atividades. Com o grupo recolhido, cada subtarefa é representada pela barra resumo do grupo — então dez dependências entre subtarefas viravam dez linhas entre as mesmas duas linhas do quadro. Sem espaço para separar, o roteador as empilhava (as pequenas voltas em cima da barra).

**Correção:** acionar **Mostrar todas** agora abre também todas as subtarefas: quem quer ver todas as linhas de dependência precisa das atividades à vista, e é o que o botão promete. O botão continua valendo — desligá-lo não mexe no estado de abertura.

**Verificação:** `npm run check` passa. No navegador, com um cronograma de dois grupos e dez vínculos entre as subtarefas: fechado, as dez linhas se amontoam nas duas linhas de agrupamento (o novelo); acionando "Mostrar todas", as subtarefas abrem e as dez linhas se espalham entre as linhas certas, uma por vínculo.

## Fase 22 — A folha de caderno abre na composição

**Pedido do usuário:** no contexto Composições, dois cliques sobre o chip ou sobre a tarefa/subtarefa na coluna de atividades devem abrir o modal folha de caderno.

**Causa:** o quadro já sabe abrir a folha (dois cliques no chip e na linha da coluna de atividades), mas a composição ligava `onOpenDetails` para uma função vazia — a folha nunca abria. E, mesmo abrindo, a folha da composição tem de ser a da atividade de **origem**: o id da linha da composição é prefixado pelo cronograma (para que as atividades de cronogramas diferentes convivam sem colidir), e as anotações moram no cronograma de origem.

**Entregas:**
- **Composição** (`CompositionPage.tsx`): `onOpenDetails` abre a folha da atividade de origem, com o progresso e o período efetivos do próprio cronograma (e não os da linha prefixada). O agrupamento (o cronograma) não tem folha, e o duplo clique nele não abre nada. A folha na composição é somente leitura: a anotação é do cronograma de origem, e editar uma composição nunca concede edição sobre os cronogramas de origem.
- **Domínio** (`compositionDataset.ts`): `compositionSourceTasks` devolve a atividade de origem por trás do id prefixado da composição.
- **Quadro** (`TimelineBoard.tsx`): o duplo clique no botão de recolher/expandir não abre a folha — o gesto ali é o de expandir, não o de abrir.

**Verificação:** `npm run check` passa (lint + build + 61 grupos de teste de domínio, com o caso da composição cobrindo o mapa da atividade de origem). No navegador, na composição real MLE e Renajud Restrição: dois cliques no chip da Homologação abrem a folha com início 07/12/2026, fim 18/01/2027 e setor SGS, STI 1, SPI — as datas e o setor do cronograma de origem; dois cliques no nome da Infraestrutura na coluna abrem a folha com início 07/01/2027 e fim 15/01/2027 (as datas reais, e não as da coluna); as anotações são carregadas da atividade de origem e o campo de anotação fica desabilitado, porque a composição só lê; dois cliques no agrupamento MLE não abrem nada.

## Fase 21 — A composição passa a mostrar as datas reais

**Problema levantado pelo usuário:** a correção da semana de calendário (Fase 20) foi aplicada aos cronogramas, mas na composição as barras continuavam em outro lugar. Comparando o cronograma MLE (jan/2027) com a composição MLE + Renajud Restrição, a mesma atividade aparecia em datas diferentes: a Infraestrutura, de 07→15/01 no cronograma, aparecia de 03→16/01 na composição; a Estrutura Operacional, de 18→26/01, aparecia de 17→30/01.

**Causa:** a composição nunca mostrava os períodos reais. Desde as primeiras fases da composição, `buildCompositionDataset` **encaixava** cada período nas fronteiras da semana (`startOfTimelineWeek`/`endOfTimelineWeek`), para as barras de todos os cronogramas caírem nas mesmas divisórias e a comparação ser lida semana a semana. Com a Fase 20, o encaixe passou a ser o da semana de calendário — as barras da composição passaram a bater exatamente com as bordas das colunas, mas os períodos continuavam esticados: uma atividade de 07 a 15/01 virava 03 a 16/01. A grade de semana já está desenhada como coluna, então o esticamento não era mais necessário para alinhar a comparação, e só escondia o deslocamento real entre os cronogramas.

**Decisão do usuário:** as barras da composição passam a mostrar as datas reais, como no cronograma.

**Entregas:**
- **Composição** (`compositionDataset.ts`): as atividades e os agrupamentos mantêm os próprios períodos; o encaixe na semana saiu.
- **Domínio** (`src/domain/timeline.ts`): `startOfTimelineWeek` e `endOfTimelineWeek` saíram — não há mais nenhum código que estica período para a grade de semana.

**Verificação:** `npm run check` passa (lint + build + 61 grupos de teste de domínio, com o caso da composição ajustado: os períodos do dataset são os do cronograma). No navegador (composição montada numa página temporária, com o MLE aberto e o Renajud fechado, os dados de janeiro/2027 do usuário): a Infraestrutura aparece de 07 a 15/01, a Estrutura Operacional de 18 a 26/01 e a Capacitação de 18 a 31/01 — as mesmas datas do cronograma; clicar na coluna de 03/01 a 09/01 abre a semana de 03/01 a 09/01 com a Infraestrutura a partir do dia 07. A página temporária foi removida depois.

## Fase 20 — A coluna da semana passa a ser a semana de calendário

**Problema levantado pelo usuário:** na visão por mês (e na de todos os meses), a coluna W1..W4 e a semana que se abre ao clicar nela não eram a mesma coisa. O mês era dividido em **quatro fatias iguais**, mas o clique abria a **semana de calendário (domingo a sábado) que contém o primeiro dia da fatia**. Em janeiro de 2027, a coluna W1 cobria os dias 1 a 8 e abria a semana de 27/12 a 02/01: os dias 3 a 8 ficavam de fora, e uma atividade que começava no dia 07 aparecia desenhada dentro de W1 e sumia ao clicar nela. Os dias 10 a 16 e o dia 31 de janeiro não eram alcançáveis por nenhum clique nas colunas do mês (o mesmo em dez/2026 e em fev/2027).

**Causa:** duas definições de semana convivendo no mesmo código. A coluna vinha de `monthBlockEdges` (o mês em quatro partes), enquanto o clique vinha de `weekWindowForBlock` (a semana de calendário que contém o primeiro dia do bloco). Além disso, a coluna era **desenhada** como um quarto exato da largura do mês, enquanto os blocos eram definidos por dias — a divisória de janeiro caía no dia 7,75 e a de um mês de 30 dias no dia 22,5: o dia 8 (que o código dizia ser W1) invadia visualmente W2. E as etiquetas de setor eram centralizadas sobre a barra **já recortada** pela janela, então a mesma etiqueta apontava para dias diferentes conforme a visão.

**Decisão do usuário:** a coluna da semana passa a ser a **semana de calendário** (domingo a sábado), e clicar nela abre exatamente os sete dias dessa semana.

**Entregas:**
- **Domínio** (`src/domain/timeline.ts`): `calendarWeeksOfMonth` (as semanas que atravessam o mês, com a parte que cabe dentro dele), `weekWindowForColumn` (a janela que a coluna abre) e `xInCameraRaw` (a posição sem o recorte). `monthBlockEdges`, `monthBlockIndex`, `monthBlockRange` e `weekDividers` saíram: os quatro blocos do mês e as divisórias em fração da largura não existem mais. `startOfTimelineWeek` e `endOfTimelineWeek` (o encaixe das barras na composição) passam a ser o domingo e o sábado da semana de calendário.
- **Quadro** (`TimelineBoard.tsx`): o clique na coluna abre a semana dela; a etiqueta de setor é ancorada no centro da barra inteira (`xInCameraRaw`), e não no pedaço visível; a coluna estreita demais para o rótulo (a primeira e a última do mês podem ter um ou dois dias) mostra só a dica, com as datas.
- **Composição** (`compositionDataset.ts`): as barras continuam encaixadas na grade de semana, agora na semana de calendário — a mesma que o cronograma usa.

**Verificação:** `npm run check` passa (lint + build + 61 grupos de teste de domínio, com casos novos para a cobertura do mês — todo dia cai em exatamente uma semana e as semanas são encadeadas —, para a divisória da coluna caindo no dia exato e para a etiqueta fora do recorte). No navegador (quadro montado numa página temporária, com janeiro de 2027): a visão de todos os meses mostra dezembro com 5 colunas, janeiro com 6 (a primeira com os dias 1 e 2, a última só o dia 31), fevereiro com 5 e março com 5; a atividade que começa no dia 07 fica dentro da coluna de 03/01 a 09/01; clicar nessa coluna abre a semana de 03/01 a 09/01, com a atividade aparecendo a partir do dia 07; a coluna estreita de 31/01 abre a semana de 31/01 a 06/02, que atravessa a virada do mês. A página temporária foi removida depois.
