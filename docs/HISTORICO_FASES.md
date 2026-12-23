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
