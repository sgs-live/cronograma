# Arquitetura da Plataforma de Cronogramas Gantt

## Visão geral

A aplicação é uma **SPA** (React + TypeScript + Vite) publicada como site estático no **GitHub Pages** sob o subdiretório `/cronograma/`. Não há servidor próprio: todo o acesso a dados é feito diretamente do frontend para o **Supabase** (Auth + PostgREST), com autorização garantida no PostgreSQL por **Row Level Security (RLS)**.

Decisões arquiteturais centrais:

1. **Segurança no banco, não na interface**: toda regra de escrita é aplicada por políticas RLS e funções `SECURITY DEFINER`; a UI apenas reflete o papel calculado.
2. **Schema dedicado `gantt`**: o projeto Supabase é compartilhado com outros sistemas (219 tabelas em `public`). Todas as tabelas da plataforma ficam no schema `gantt`, exposto no PostgREST (`db_schema` inclui `gantt`), sem colidir com tabelas existentes.
3. **Entidades independentes**: cronogramas e composições têm proprietário, editores e permissões próprios. Editar uma composição nunca concede edição sobre os cronogramas de origem.
4. **Quadro próprio no editor**: o editor de cronograma desenha o quadro inteiro em SVG (`src/features/gantt/board/`), sem biblioteca de Gantt; o SVAR permanece apenas na visualização de composição (`src/features/gantt/svar/*`), única parte que importa `@svar-ui/react-gantt`.
5. **Regras puras testáveis**: datas, hierarquia, ciclos, a linha do tempo e o mapeamento para o SVAR vivem em `src/domain/` e `src/features/gantt/svar/*Mapping.ts`, sem dependência de React/Supabase, cobertos por `scripts/check-domain.ts`.

## Diagrama de camadas

```
┌──────────────────────────── Páginas / Features (React) ─────────────────────────────┐
│ auth · dashboard · schedules (editor) · compositions                                │
└──────────────┬─────────────────────────────┬─────────────────────┬──────────────────┘
               │                             │                     │
        ┌──────▼──────┐              ┌───────▼────────┐    ┌───────▼─────────────┐
        │  services/  │              │   domain/      │    │ features/gantt/      │
        │ (Supabase)  │              │ regras puras   │    │ board (editor) + svar │
        └──────┬──────┘              └────────────────┘    └─────────────────────┘
               │
        ┌──────▼───────────────────────────────────────────────────────────────┐
        │ Supabase JS (cliente único tipado: Database, db.schema = 'gantt')    │
        └──────┬───────────────────────────────────────────────────────────────┘
               │ HTTPS
        ┌──────▼───────────────────────────────────────────────────────────────┐
        │ Supabase: Auth (JWT) + PostgREST (Accept-Profile: gantt) + RLS      │
        │ PostgreSQL: schema gantt (tabelas, funções, gatilhos, políticas)    │
        └──────────────────────────────────────────────────────────────────────┘
```

## Estrutura de pastas (detalhada)

| Caminho | Responsabilidade |
|---|---|
| `src/lib/env.ts` | Leitura das variáveis `VITE_*`, validação de presença e montagem da URL de retorno da recuperação de senha. |
| `src/lib/supabase.ts` | Cliente Supabase único, tipado com `Database`, schema `gantt`, PKCE e sessão persistente. |
| `src/lib/dates.ts` | Datas sem fuso no formato `YYYY-MM-DD` (parse/format local, soma de dias, conversão de valores do SVAR e índice de dia). |
| `src/types/database.types.ts` | Tipos gerados do banco (`supabase gen types typescript --schema gantt`). |
| `src/types/domain.ts` | Aliases e tipos de domínio (ProjectWithOwner, TaskRow, CompositionWithOwner, papéis etc.). |
| `src/services/profiles.ts` | Leitura/atualização do perfil do usuário autenticado. |
| `src/services/projects.ts` | Listar/obter/criar/atualizar/excluir cronogramas, projetos compartilhados comigo, papel do usuário e `duplicateProject`. |
| `src/services/tasks.ts` / `dependencies.ts` | Listar e persistir em lote (upsert/delete) tarefas e dependências. |
| `src/services/editors.ts` | RPCs de editores de cronograma e de composição + tradução de erros. |
| `src/services/compositions.ts` | CRUD de composições e vínculos (ordem, cor, visibilidade), `createComposition`, papel e tradução de erros. |
| `src/features/auth/` | `AuthProvider` (sessão + perfil + recuperação/redefinição), `RequireAuth`, `GuestOnly`, `AuthLayout` e páginas de login/recuperação/redefinição. |
| `src/features/dashboard/` | Dashboard unificado de cronogramas e composições. |
| `src/features/compositions/` | `CompositionPage` (visualização + painel de configuração), `CompositionCreateDialog`, `CompositionShareDialog`. |
| `src/features/gantt/board/` | Quadro do editor: `TimelineBoard` (coluna de atividades + linha do tempo em SVG, com a linha da tarefa, as barras e os elos de dependência). |
| `src/features/gantt/svar/` | SVAR restrito à composição: `CompositionGantt` + `compositionMapping.ts` + `mapping.ts` + `columns.ts`. |
| `src/domain/tasks.ts` | Subárvore, próxima posição, descendência, ordenação pais-primeiro, `applyMoveTask`, `applyIndentTask`, `applyReparentTask` (mover para outro pai), `applyMovePeriod`/`applyResizePeriod` (mover e redimensionar no tempo), `listParentCandidates`, `planTaskDeletion` (excluir em cascata ou promover subtarefas). |
| `src/domain/timeline.ts` | Regras puras da linha do tempo: linhas (tarefa e subtarefas), escala em meses com quatro semanas, conversões data↔posição, tom claro da cor e dependências visíveis. |
| `src/domain/colors.ts` | Paleta de cores das atividades, cor neutra, `withAlpha` e o CSS das barras da composição. |
| `src/domain/dependencies.ts` | Duplicidade e detecção de ciclos em dependências. |
| `src/router/AppRouter.tsx` | HashRouter, rotas protegidas e lazy loading das telas do cronograma e da composição. |
| `src/components/` | `ErrorBoundary`, `AppShell` (header, menu do usuário, Suspense), `BrandMark`, `FullScreenLoader`, UI shadcn. |
| `scripts/check-domain.ts` | Testes de domínio executados por `npm test`. |
| `supabase/migrations/` | Migrações SQL versionadas. |
| `supabase/tests/` | Suítes SQL de segurança/integridade. |
| `docs/` | Documentação da construção. |

## Rotas

| Rota (Hash) | Acesso | Descrição |
|---|---|---|
| `#/login` | Visitante | Login (redireciona autenticados para o dashboard). |
| `#/forgot-password` | Visitante | Solicitação de link de recuperação. |
| `#/reset-password` | Sessão de recuperação | Definição de nova senha; trata link inválido/expirado. |
| `#/` | Autenticado | Dashboard de cronogramas e composições. |
| `#/projects/:projectId` | Autenticado | Editor (proprietário/editor) ou visualizador (somente leitura). Lazy-loaded. |
| `#/compositions/:compositionId` | Autenticado | Visualização integrada + painel de configuração (editores). Lazy-loaded. |
| `*` | Qualquer | Redireciona para `#/`. |

O uso de **HashRouter** garante funcionamento no GitHub Pages sem regras de reescrita (recarregar em qualquer rota continua funcionando). O `base` do Vite é `/cronograma/` (configurável por `VITE_BASE_PATH`).

## Autenticação e sessão

- `@supabase/supabase-js` com `persistSession`, `autoRefreshToken`, `detectSessionInUrl` e `flowType: 'pkce'`.
- `AuthProvider` centraliza `session`, `user`, `profile`, `isLoading`, `isRecovery` e ações (`signIn`, `signOut`, `requestPasswordReset`, `updatePassword`).
- O perfil é carregado de `gantt.profiles` sempre que o usuário autenticado muda (com guarda para não exibir perfil de outro usuário após troca de sessão).
- **Recuperação de senha**: `resetPasswordForEmail` com `redirectTo = origin + base + '#/reset-password'`. O Supabase acrescenta `?code=...` antes do fragmento (`https://sgs-live.github.io/cronograma/?code=...` + `#/reset-password`); o `auth-js` lê os parâmetros da query, troca o código pela sessão (PKCE) usando o `code_verifier` salvo no armazenamento local. A página `ResetPasswordPage` exibe o formulário quando há sessão de recuperação, atualiza a senha (`updateUser`), encerra a sessão e orienta novo login; sem sessão, mostra “Link inválido ou expirado” com orientação de solicitar novo link no mesmo navegador.
- Erros comuns do Auth são traduzidos em `auth-errors.ts`.
- A conta já existente no projeto compartilhado tem `disable_signup = true`; não há tela de cadastro.

## Fluxo de dados — Editor do Cronograma

1. **Carga**: `getProject` → `fetchProjectRole` (proprietário ou RPC `is_project_editor`) → `listTasks` + `listDependencies` + `listGroups` em paralelo.
2. **Linha do tempo**: o quadro tem **uma única visualização**, no formato do desenho de referência, montada em `src/domain/timeline.ts`:

   | Elemento | Desenho |
   |---|---|
   | Coluna de atividades | à esquerda, com o nome do cronograma no cabeçalho; cada tarefa em negrito e as subtarefas recuadas e em tom apagado |
   | Escala | meses de largura fixa, com quatro semanas cada (W1..W4) |
   | Linha da tarefa | uma linha horizontal que atravessa a faixa inteira; a barra da tarefa em cima, com o **responsável** escrito sobre o início da barra |
   | Subtarefas | linhas abaixo da tarefa, com a barra no tom claro da cor da tarefa |
   | Dependências | elos em cotovelo ligando o fim de uma barra ao início da outra |

   - As linhas são produzidas por `buildTimelineRows`; a escala por `buildTimelineScale`; as dependências visíveis por `buildVisibleLinks`.
   - O período exibido na linha é o efetivo (`computeEffectiveRanges`): o prazo próprio da atividade unido ao dos descendentes.
   - A cor pertence à tarefa: cada atividade tem a sua cor e a subtarefa usa o **tom claro** da tarefa.
3. **Desenho**: `TimelineBoard` desenha a coluna de atividades e a linha do tempo em SVG, com cabeçalho de meses e semanas, grade vertical, linha da tarefa, barras e elos.
4. **Interações** (eventos de ponteiro no SVG):
   - arrastar a barra move a atividade (`applyMovePeriod`: a subárvore inteira desliza, preservando os intervalos internos);
   - arrastar as bordas redimensiona a subtarefa (`applyResizePeriod`); a barra da tarefa é o resumo do conjunto e não tem punho de redimensionamento;
   - arrastar o círculo branco sobre a barra até outra barra cria uma dependência FS (duplicidade e ciclo são recusados);
   - clicar seleciona; dois cliques abrem o diálogo de edição; a seta ao lado do nome recolhe as subtarefas.
5. **Mutação**: as alterações atualizam o estado local e enfileiram no autosave; a ordenação entre irmãs passa pelo diálogo (`applyMoveTask`).
6. **Persistência**: `useAutosave` agrupa upserts/deletes de tarefas e dependências e grava no Supabase (ver abaixo).
7. **Aparência**: parte concluída sólida e parte pendente translúcida, sempre na cor da linha; o dia atual é destacado pela linha `cg-today-line`.

> A visualização de composição permanece no SVAR (`src/features/gantt/svar/`), em modo somente leitura.

### Salvamento automático (`useScheduleAutosave`)

- Fila em memória: `taskUpserts` (Map id→tarefa, mantendo só o último estado), `taskDeletes`, `dependencyUpserts`, `dependencyDeletes`.
- **Debounce de 800 ms** após a última alteração; ao disparar, tira um snapshot da fila e grava em ordem: excluir tarefas → upsert de tarefas (pais antes dos filhos via `sortTasksParentsFirst` → respeita a FK composta) → excluir dependências → upsert de dependências.
- Alterações novas durante um salvamento ficam em nova fila e disparam outro ciclo.
- Em erro: snapshot é devolvido à fila (operações idempotentes), status vira `error` com mensagem traduzida e botão “Tentar novamente”.
- Eventos do navegador: `online` reenvia pendências; `beforeunload` alerta se houver algo pendente/salvando; ao desmontar (troca de rota) tenta concluir pendências.
- Status exibido no cabeçalho: pendentes, salvando, salvo ou erro.

## Fluxo de dados — Composições

1. **Criação**: diálogo no dashboard seleciona ordenadamente ≥ 2 cronogramas; RPC `create_composition` cria composição + vínculos atomicamente (com paleta inicial).
2. **Carga**: `getComposition` (com proprietário, vínculos e cronogramas embutidos) → papel (`is_composition_editor`) → tarefas e dependências de cada cronograma participante em paralelo.
3. **Montagem**: `buildCompositionDataset(sources, collapsedNodeIds)` gera o dataset somente leitura:
   - grupo virtual `group:<projectId>` (tarefa resumo) por cronograma visível com atividades;
   - atividades com ID `<projectId>:<taskId>` e `parent` interno ou o grupo;
   - dependências apenas do próprio cronograma, com IDs prefixados;
   - cores: o grupo virtual (cronograma) usa a cor do vínculo na composição; as atividades usam a cor da própria atividade e, sem cor, a cor do cronograma (CSS dinâmico);
   - cronogramas ocultos ou sem atividades ficam fora da linha do tempo; o intervalo é calculado automaticamente pelo SVAR (`autoScale`).
4. **Interação**: `CompositionGantt` usa o SVAR com `readonly`; apenas `open-task` é ouvido para preservar expandir/recolher entre re-renderizações; zoom via API.
5. **Configuração** (somente proprietário/editores da composição): reordenar, cor, ocultar/exibir, remover (bloqueado quando restam ≤ 2), adicionar cronogramas existentes, editar nome/descrição e compartilhar. Cada operação usa `withConfig` (estado “Salvando configuração...”, erro traduzido e recarga da composição para reverter estado otimista em caso de falha).
6. Para leitores, a ocultação é apenas local (não persiste).

## Modelo de segurança (resumo)

- **Papéis**: `owner` (`owner_id = auth.uid()`), `editor` (linha ativa em `project_editors`/`composition_editors`), `viewer` (demais autenticados).
- **RLS** em todas as tabelas; funções auxiliares `is_project_editor`/`is_composition_editor` são `SECURITY DEFINER` para evitar recursão de políticas.
- **Escrita de editores apenas via RPC** `grant_*_editor` / `revoke_*_editor` (SECURITY DEFINER) que validam proprietário, normalizam o e-mail, consultam `auth.users` internamente, rejeitam auto-concessão/duplicidade/inexistente e registram `revoked_at`/`revoked_by`.
- **`owner_id` imutável** por gatilho; exclusão do cronograma/composição apenas pelo proprietário.
- **Integridade**: FKs compostas garantem tarefas/dependências do mesmo cronograma; gatilhos impedem ciclos de hierarquia e de dependências; checks de datas/marcos/progresso/nome; `updated_at` por gatilho.
- **Privilégios mínimos**: `anon` sem grants e sem uso do schema; `PUBLIC` sem execução de funções; `authenticated` só o necessário; `service_role` apenas para administração fora do frontend.
- **Frontend** usa somente a chave pública `anon`; `service_role` nunca é embutida no bundle.

Detalhes completos de tabelas, funções, políticas e privilégios em [BANCO_DE_DADOS.md](BANCO_DE_DADOS.md).

## Tratamento de erros e resiliência

- `ErrorBoundary` global com mensagem amigável e recarga.
- Páginas tratam carregamento, “não encontrado”, falha de carregamento e ações inválidas com `Alert` em português.
- Serviços traduzem erros conhecidos (e-mail não cadastrado, auto-concessão, duplicidade, RLS, mínimo de cronogramas, projeto/composição inexistente etc.).
- Autosave mantém alterações em memória em caso de falha, com retry manual e automático ao voltar a conexão.
- Requisições de rede: falhas de conexão são identificadas no autosave; nas demais operações exibem mensagem genérica com orientação de tentar novamente.

## Desempenho

- **Code splitting por rota**: `SchedulePage` (quadro próprio) e `CompositionPage` (que carrega o SVAR e seu CSS) são `React.lazy`; o bundle inicial contém apenas login/dashboard e o núcleo React/Supabase/shadcn. O `AppShell` envolve o `Outlet` em `Suspense` com fallback local.
- CSS do SVAR (`all.css`, ~162 kB) só é baixado na tela de composição; o editor usa apenas o CSS do quadro (`.cg-board*`).
- Tema escuro em todo o sistema (`:root` e `.dark` com a mesma paleta azul-marinho do quadro); o `<html>` já nasce com a classe `dark`.
- Memoização do quadro (`useMemo` por `tasks`/`collapsedIds`) e do mapeamento para o SVAR; adaptadores atualizam `handlersRef` em efeito para registrar eventos uma única vez.
- Composição carrega dados dos cronogramas em paralelo; salvamento agrupado por debounce evita chamadas durante arrastar/redimensionar (eventos `inProgress` são ignorados).
- Nenhuma dependência de Realtime; alterações de origem aparecem na próxima abertura/recarga.

## Acessibilidade e responsividade

- Rótulos `aria-label`/`title` em botões icônicos, foco visível (ring) nos componentes shadcn, textos alternativos e `role="status"` em indicadores de salvamento/carregamento.
- Layout responsivo: grids do dashboard em 1/2/3 colunas; página de composição em duas colunas a partir de `xl` (painel vai para baixo em telas menores); cabeçalhos e toolbars com quebra de linha; diálogos com largura máxima e rolagem vertical (`max-h-[calc(100svh-2rem)] overflow-y-auto`).
- O quadro tem rolagem própria (a coluna de atividades fica fixa à esquerda enquanto a linha do tempo rola); a composição usa o modo compacto nativo do SVAR.
