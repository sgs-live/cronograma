# Cronograma — Plataforma de Cronogramas Gantt

SPA para criação, edição, visualização, compartilhamento e composição de cronogramas no formato Gantt.

**Status:** Fase 1 (Infraestrutura) — projeto base, autenticação e publicação contínua configurados.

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

## Estrutura

```
src/
├─ components/brand        identidade visual
├─ components/layout       AppShell, loader de tela cheia
├─ components/ui           componentes shadcn/ui
├─ features/auth           AuthProvider, guards e páginas de autenticação
├─ features/dashboard      dashboard (módulos das próximas fases)
├─ lib                     env.ts, supabase.ts (cliente único), utils.ts
└─ router                  HashRouter e rotas
```

O restante da arquitetura planejada (`services/`, `domain/`, `features/schedules`, `features/compositions`, `features/permissions`, `features/gantt/svar`) será criado conforme as fases seguintes.

## Publicação

Push na branch `main` dispara `.github/workflows/deploy.yml`: instala dependências, executa o build e publica `dist/` no GitHub Pages via GitHub Actions. O Pages do repositório deve estar configurado com origem **GitHub Actions**.
