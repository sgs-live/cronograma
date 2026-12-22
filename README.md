# Cronograma — Plataforma de Cronogramas Gantt

SPA para criação, edição, visualização, compartilhamento e composição de cronogramas no formato Gantt.

**Status:** Fase 5 (Composições) — visualização integrada de dois ou mais cronogramas na mesma linha do tempo, com grupos por origem, cores, ordem, visibilidade, persistência e compartilhamento próprio. Acabamento (Fase 6) na próxima etapa.

- Produção: https://sgs-live.github.io/cronograma/
- Repositório: https://github.com/sgs-live/cronograma
- Backend: Supabase (projeto `rdkvvigjmowtvhxqlrnp`) — autenticação, banco PostgreSQL e RLS.

## Stack

- React 19 + TypeScript + Vite
- Tailwind CSS v4 + shadcn/ui + Lucide React
- React Router (HashRouter, compatível com GitHub Pages)
- Supabase JS (Auth + API oficial)
- SVAR React Gantt (núcleo MIT) — será encapsulado na camada `src/features/gantt/svar` (Fase 3)

## Desenvolvimento local

Requisitos: Node.js 22+ e npm.

```bash
npm install
cp .env.example .env.local   # preencha as variáveis locais
npm run dev                  # http://localhost:5173/cronograma/
```

Scripts:

| Script | Descrição |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Verificação de tipos (`tsc -b`) + build de produção em `dist/` |
| `npm run lint` | ESLint |
| `npm run preview` | Pré-visualização do build |

## Variáveis de ambiente

| Variável | Descrição |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Chave pública (anon/publishable). **Nunca use `service_role` no frontend.** |
| `VITE_BASE_PATH` | Caminho base de publicação (padrão `/cronograma/`) |

Localmente, use `.env.local` (não versionado). No GitHub Actions, as duas primeiras são lidas de *Repository variables* (`vars.VITE_SUPABASE_URL` e `vars.VITE_SUPABASE_ANON_KEY`).

## Autenticação

- Login exclusivamente via Supabase Auth, apenas para usuários já cadastrados (sem cadastro público).
- Recuperação de senha por e-mail com retorno para `https://sgs-live.github.io/cronograma/#/reset-password`.
- URLs configuradas no Supabase Auth:
  - Site URL: `https://sgs-live.github.io/cronograma/`
  - Redirect URLs: `https://sgs-live.github.io/cronograma/**`, `http://localhost:5173/**`

## Banco de dados (Supabase)

- Schema dedicado `gantt`, exposto na API do Supabase (`db_schema` inclui `gantt`).
- Tabelas: `profiles`, `projects`, `tasks`, `dependencies`, `compositions`, `composition_projects`, `project_editors`, `composition_editors`.
- RLS habilitado em todas as tabelas (24 políticas); privilégios mínimos para `authenticated`; `anon` sem acesso ao schema.
- Funções RPC (`SECURITY DEFINER`): `grant_project_editor`, `revoke_project_editor`, `list_project_editors` e equivalentes `grant_composition_editor`, `revoke_composition_editor`, `list_composition_editors`.
- Integridade no banco: datas consistentes, marcos com data única, hierarquia de tarefas sem ciclos, dependências sem ciclos e somente entre tarefas do mesmo cronograma, `owner_id` imutável, exclusão em cascata.
- Migração: `supabase/migrations/20261222000001_init_gantt.sql`.
- Testes de RLS/RPC: `supabase/tests/phase2_rls_test.sql` (64 casos executados em transação revertida; nenhum dado de teste persistido).
- Tipos TypeScript gerados: `src/types/database.types.ts` (`supabase gen types typescript --project-id rdkvvigjmowtvhxqlrnp --schema gantt`).

Matriz de permissões aplicada: todos os autenticados visualizam cronogramas e composições; escrita apenas para proprietário ou editor ativo; exclusão e gerenciamento de editores apenas pelo proprietário; editor de composição não recebe permissão sobre os cronogramas de origem.

## Editor Gantt (Fase 3)

- **Dashboard (`/#/`)**: seções “Meus cronogramas”, “Compartilhados comigo” (editor autorizado) e “Demais cronogramas disponíveis” (somente leitura), com criação, abertura e exclusão (proprietário).
- **Editor/visualizador (`/#/projects/:id`)**: grade + linha do tempo, criação/edição/exclusão de atividades, subtarefas hierárquicas, marcos, progresso, cores, datas, dependências término-início (FS) com bloqueio de ciclos, expandir/recolher, zoom, destaque do dia atual e modo somente leitura para quem não tem permissão de edição.
- **SVAR React Gantt (núcleo MIT)** isolado em `src/features/gantt/svar/` (`GanttAdapter.tsx` e `mapping.ts`); o restante do app não importa a biblioteca.
- **Salvamento automático** (`src/features/schedules/useAutosave.ts`): debounce de 800 ms, agrupamento de alterações, indicador “pendentes / salvando / salvo / erro”, retentativa manual, reenvio automático ao voltar a conexão e aviso ao fechar a página com alterações pendentes.
- **Compartilhamento** (`ShareDialog`): o proprietário concede/revoga edição por e-mail via RPCs; o editor vê apenas as próprias autorizações (política RLS adicional em `supabase/migrations/20261222000002_editors_select_own.sql`).
- **Datas**: o banco armazena datas inclusivas (`YYYY-MM-DD`); a conversão para o SVAR (fim exclusivo, `inclusiveEnd`) fica centralizada em `src/features/gantt/svar/mapping.ts` e `src/lib/dates.ts`.
- **Testes**: RLS/RPC com 64 casos (`supabase/tests/phase2_rls_test.sql`); lógica de domínio do Gantt (datas, movimentação, indentação, ciclos) validada com script temporário `tsx`.

## Dashboard (Fase 4)

- **Organização**: “Meus cronogramas” (proprietário), “Compartilhados comigo” (editor autorizado) e “Demais cronogramas disponíveis” (visualização), com proprietário, papel, data de atualização e contadores.
- **Busca** por nome, descrição ou proprietário (sem diferenciar maiúsculas/minúsculas ou acentos).
- **Duplicação** disponível para qualquer cronograma visível: chama a RPC atômica `gantt.duplicate_project`, que copia metadados, tarefas, hierarquia e dependências para um novo cronograma de propriedade de quem duplicou (sem herdar editores) e abre a cópia em seguida.
- **Gerenciamento dos próprios projetos**: criar, compartilhar (diálogo de editores direto no card), duplicar e excluir (com confirmação).
- **Ações conforme o papel**: proprietário e editor abrem em modo de edição; os demais abrem em modo de visualização (“Visualizar”).
- Migração: `supabase/migrations/20261222000003_duplicate_project.sql` (função `SECURITY DEFINER`, execução apenas para `authenticated`).
- Testes: `supabase/tests/phase4_duplicate_project_test.sql` (17 casos em transação revertida).

## Composições (Fase 5)

- **Dashboard**: seções “Minhas composições”, “Compartilhadas comigo” e “Demais composições disponíveis”, com busca também por cronogramas participantes, contagem de cronogramas, proprietário, data de atualização, criar, abrir/visualizar, compartilhar e excluir (proprietário).
- **Nova composição**: diálogo com nome, descrição e seleção ordenada de dois ou mais cronogramas; criação atômica pela RPC `gantt.create_composition` (remove duplicados preservando a ordem, aplica paleta inicial de cores).
- **Visualização (`/#/compositions/:id`)**: linha do tempo compartilhada e somente leitura com o SVAR, um grupo (tarefa resumo virtual) por cronograma de origem, atividades com IDs prefixados pelo cronograma, dependências apenas internas de cada origem e intervalo temporal calculado automaticamente.
- **Identificação de origem**: cada cronograma recebe uma cor de identificação; atividades sem cor própria herdam a cor do cronograma e atividades com cor própria a mantêm; grupos podem ser expandidos/recolhidos.
- **Painel da composição** (proprietário/editores): reordenar cronogramas, alterar cores, ocultar/exibir (persistido), remover (mínimo de dois cronogramas), adicionar outros cronogramas existentes e abrir o cronograma original. Para os demais usuários, a ocultação é apenas temporária (não persiste).
- **Permissões independentes**: editar a composição (metadados, ordem, cores, visibilidade, participantes) não concede edição nos cronogramas de origem; compartilhamento próprio via `composition_editors` e RPCs `grant/revoke/list_composition_editor`.
- **Domínio/mapeamento**: `src/features/gantt/svar/compositionMapping.ts` e `CompositionGantt.tsx` (adaptador somente leitura); serviços em `src/services/compositions.ts`; páginas e diálogos em `src/features/compositions/`.
- Migração: `supabase/migrations/20261222000004_create_composition.sql`.
- Testes: `supabase/tests/phase5_composition_test.sql` (23 casos em transação revertida).

## Estrutura

```
src/
├─ components/brand        identidade visual
├─ components/layout       AppShell, loader de tela cheia
├─ components/ui           componentes shadcn/ui
├─ features/auth           AuthProvider, guards e páginas de autenticação
├─ domain                  regras puras (dependências, hierarquia de tarefas)
├─ features/dashboard      dashboard de cronogramas e composições
├─ features/compositions   visualização/painel de composição e diálogos
├─ features/gantt/svar     adaptadores isolados do SVAR Gantt (editor e composição)
├─ features/schedules      editor/visualizador, autosave e diálogos
├─ lib                     env.ts, supabase.ts, dates.ts, utils.ts
├─ router                  HashRouter e rotas
├─ services                acesso a dados (profiles, projects, tasks, dependencies, editors)
└─ types                   domain.ts e database.types.ts
```

O acabamento (Fase 6) e a validação final de recuperação de senha serão realizados conforme as etapas seguintes.

## Publicação

Push na branch `main` dispara `.github/workflows/deploy.yml`: instala dependências, executa o build e publica `dist/` no GitHub Pages via GitHub Actions. O Pages do repositório deve estar configurado com origem **GitHub Actions**.
