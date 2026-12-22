# Cronograma — Plataforma de Cronogramas Gantt

SPA para criação, edição, visualização, compartilhamento e composição de cronogramas no formato Gantt.

**Status:** Fase 2 (Autenticação e permissões) — login, perfis, RLS e autorização de editores por e-mail implementados no banco. Editor Gantt na próxima fase.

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
- Testes de RLS/RPC: `supabase/tests/phase2_rls_test.sql` (63 casos executados em transação revertida; nenhum dado de teste persistido).
- Tipos TypeScript gerados: `src/types/database.types.ts` (`supabase gen types typescript --project-id rdkvvigjmowtvhxqlrnp --schema gantt`).

Matriz de permissões aplicada: todos os autenticados visualizam cronogramas e composições; escrita apenas para proprietário ou editor ativo; exclusão e gerenciamento de editores apenas pelo proprietário; editor de composição não recebe permissão sobre os cronogramas de origem.

## Estrutura

```
src/
├─ components/brand        identidade visual
├─ components/layout       AppShell, loader de tela cheia
├─ components/ui           componentes shadcn/ui
├─ features/auth           AuthProvider, guards e páginas de autenticação
├─ features/dashboard      dashboard
├─ lib                     env.ts, supabase.ts (cliente único, schema gantt), utils.ts
├─ router                  HashRouter e rotas
├─ services                acesso a dados (profiles, ...)
└─ types                   domain.ts e database.types.ts
```

O restante da arquitetura planejada (`domain/`, `features/schedules`, `features/compositions`, `features/permissions`, `features/gantt/svar`) será criado conforme as fases seguintes.

## Publicação

Push na branch `main` dispara `.github/workflows/deploy.yml`: instala dependências, executa o build e publica `dist/` no GitHub Pages via GitHub Actions. O Pages do repositório deve estar configurado com origem **GitHub Actions**.
