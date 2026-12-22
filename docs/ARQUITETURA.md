# Arquitetura da Plataforma de Cronogramas Gantt

## Visão geral

A aplicação é uma **SPA** (React + TypeScript + Vite) publicada como site estático no **GitHub Pages** sob o subdiretório `/cronograma/`. Não há servidor próprio: todo o acesso a dados é feito diretamente do frontend para o **Supabase** (Auth + PostgREST), com autorização garantida no PostgreSQL por **Row Level Security (RLS)**.

Decisões arquiteturais centrais:

1. **Segurança no banco, não na interface**: toda regra de escrita é aplicada por políticas RLS e funções `SECURITY DEFINER`; a UI apenas reflete o papel calculado.
2. **Schema dedicado `gantt`**: o projeto Supabase é compartilhado com outros sistemas (219 tabelas em `public`). Todas as tabelas da plataforma ficam no schema `gantt`, exposto no PostgREST (`db_schema` inclui `gantt`), sem colidir com tabelas existentes.
3. **Entidades independentes**: cronogramas e composições têm proprietário, editores e permissões próprios. Editar uma composição nunca concede edição sobre os cronogramas de origem.
4. **SVAR encapsulado**: apenas `src/features/gantt/svar/*` importa `@svar-ui/react-gantt`; o restante da aplicação trabalha com tipos de domínio e callbacks.
5. **Regras puras testáveis**: datas, hierarquia, ciclos e mapeamento para o SVAR vivem em `src/domain/` e `src/features/gantt/svar/*Mapping.ts`, sem dependência de React/Supabase, cobertos por `scripts/check-domain.ts`.

## Diagrama de camadas

```
┌──────────────────────────── Páginas / Features (React) ─────────────────────────────┐
│ auth · dashboard · schedules (editor) · compositions                                │
└──────────────┬─────────────────────────────┬─────────────────────┬──────────────────┘
               │                             │                     │
        ┌──────▼──────┐              ┌───────▼────────┐    ┌───────▼─────────────┐
        │  services/  │              │   domain/      │    │ features/gantt/svar │
        │ (Supabase)  │              │ regras puras   │    │ adapters + mapeamento│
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
| `src/lib/dates.ts` | Datas sem fuso no formato `YYYY-MM-DD` (parse/format local, soma de dias, conversão de valores do SVAR). |
| `src/types/database.types.ts` | Tipos gerados do banco (`supabase gen types typescript --schema gantt`). |
| `src/types/domain.ts` | Aliases e tipos de domínio (ProjectWithOwner, TaskRow, CompositionWithOwner, papéis etc.). |
| `src/services/profiles.ts` | Leitura/atualização do perfil do usuário autenticado. |
| `src/services/projects.ts` | Listar/obter/criar/atualizar/excluir cronogramas, projetos compartilhados comigo, papel do usuário e `duplicateProject`. |
| `src/services/tasks.ts` / `dependencies.ts` | Listar e persistir em lote (upsert/delete) tarefas e dependências. |
| `src/services/groups.ts` | Listar, criar, renomear, recolorir e excluir os grupos do cronograma (nome e cor). |
| `src/services/editors.ts` | RPCs de editores de cronograma e de composição + tradução de erros. |
| `src/services/compositions.ts` | CRUD de composições e vínculos (ordem, cor, visibilidade), `createComposition`, papel e tradução de erros. |
| `src/features/auth/` | `AuthProvider` (sessão + perfil + recuperação/redefinição), `RequireAuth`, `GuestOnly`, `AuthLayout` e páginas de login/recuperação/redefinição. |
| `src/features/dashboard/` | Dashboard unificado de cronogramas e composições. |
| `src/features/schedules/` | `SchedulePage` (editor/visualizador), `useAutosave`, diálogos `TaskDialog`, `GroupsDialog` (define a cor de cada grupo), `ProjectFormDialog`, `ShareDialog`. |
| `src/features/compositions/` | `CompositionPage` (visualização + painel de configuração), `CompositionCreateDialog`, `CompositionShareDialog`. |
| `src/features/gantt/svar/` | `GanttAdapter` + `mapping.ts` (editor) e `CompositionGantt` + `compositionMapping.ts` (composição). |
| `src/domain/tasks.ts` | Subárvore, próxima posição, descendência, ordenação pais-primeiro, `applyMoveTask`, `applyIndentTask`, `applyReparentTask` (mover para outro pai), `listParentCandidates`, `planTaskDeletion` (excluir em cascata ou promover subtarefas). |
| `src/domain/groups.ts` | Regras puras de cor dos grupos: paleta, cor efetiva da atividade, `withAlpha` e o CSS das barras (parte concluída sólida, parte pendente translúcida). |
| `src/domain/dependencies.ts` | Duplicidade e detecção de ciclos em dependências. |
| `src/router/AppRouter.tsx` | HashRouter, rotas protegidas e lazy loading das telas com SVAR. |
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

## Fluxo de dados — Editor Gantt

1. **Carga**: `getProject` → `fetchProjectRole` (proprietário ou RPC `is_project_editor`) → `listTasks` + `listDependencies` + `listGroups` em paralelo.
2. **Renderização**: `tasks`/`dependencies` do domínio são memorizadas em `buildSvarTasks`/`buildSvarLinks` e passadas ao SVAR. Tarefas com filhos tornam-se `summary` (período próprio da atividade unido ao dos descendentes, calculado por `computeEffectiveRanges`); marcos viram `milestone`; datas inclusivas do banco são convertidas para fim exclusivo do SVAR (usado com `inclusiveEnd`).
3. **Eventos do SVAR** (registrados em `init(api)`):
   - `intercept`: bloqueia criação/exclusão direta de tarefas (somente pelos nossos diálogos) e alteração de vínculos; valida e força `e2s` (FS) em `add-link` (auto-dependência, duplicidade, ciclo); normaliza texto/progresso em `update-task`.
   - `on`: `update-task` (ignora `inProgress`), `add-link`, `delete-link`, `open-task` (estado de recolhimento), `select-task` (seleção controlada), `move-task`/`indent-task` (hierarquia/ordem).
4. **Mutação**: `applySvarTaskPatch` / `applyMoveTask` / `applyIndentTask` atualizam o estado local e enfileiram alterações no autosave; validações rejeitadas mostram alerta e remontam o Gantt (`key` incrementada) para ressincronizar com o domínio.
5. **Persistência**: `useAutosave` agrupa upserts/deletes de tarefas e dependências e grava no Supabase (ver abaixo).
6. **Aparência**: a cor da barra vem sempre do grupo da atividade. O CSS dinâmico (`[data-task-id="..."]`) pinta a parte concluída na cor do grupo de forma **sólida** e a parte pendente na mesma cor de forma **translúcida** (100% de progresso deixa a barra toda sólida, 0% toda translúcida); marcos usam a cor sólida. O dia atual é destacado por `highlightTime` (classe `cg-today`).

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
   - cores: o grupo (cronograma) usa a cor do vínculo na composição; as atividades usam a cor do seu grupo no cronograma de origem e, sem grupo, a cor do cronograma (CSS dinâmico);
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

- **Code splitting por rota**: `SchedulePage` e `CompositionPage` (que carregam o SVAR e seu CSS) são `React.lazy`; o bundle inicial contém apenas login/dashboard e o núcleo React/Supabase/shadcn. O `AppShell` envolve o `Outlet` em `Suspense` com fallback local.
- CSS do SVAR (`all.css`, ~162 kB) só é baixado nas telas de cronograma/composição.
- Memoização do mapeamento para o SVAR (`useMemo` por `tasks`/`dependencies`/`collapsedIds`); adaptadores atualizam `handlersRef` em efeito para registrar eventos uma única vez.
- Composição carrega dados dos cronogramas em paralelo; salvamento agrupado por debounce evita chamadas durante arrastar/redimensionar (eventos `inProgress` são ignorados).
- Nenhuma dependência de Realtime; alterações de origem aparecem na próxima abertura/recarga.

## Acessibilidade e responsividade

- Rótulos `aria-label`/`title` em botões icônicos, foco visível (ring) nos componentes shadcn, textos alternativos e `role="status"` em indicadores de salvamento/carregamento.
- Layout responsivo: grids do dashboard em 1/2/3 colunas; página de composição em duas colunas a partir de `xl` (painel vai para baixo em telas menores); cabeçalhos e toolbars com quebra de linha; diálogos com largura máxima e rolagem vertical (`max-h-[calc(100svh-2rem)] overflow-y-auto`).
- O SVAR é usado em modo compacto nativo quando o espaço é reduzido e possui rolagem própria na linha do tempo.
