# Operação, publicação e manutenção

## Ambientes e endereços

| Item | Valor |
|---|---|
| Repositório | `https://github.com/sgs-live/gantty` (público, branch `main`) |
| Produção | `https://sgs-live.github.io/gantty/` (GitHub Pages, HTTPS forçado) |
| Conta GitHub | `sgs-live` (tipo User; `sgs-live.github.io` é o domínio Pages da conta) |
| Projeto Supabase | `rdkvvigjmowtvhxqlrnp` (compartilhado; schema `gantt`) |
| Local | `http://localhost:5173/gantty/` (Vite dev) |

## Publicação (GitHub Pages + Actions)

O workflow `.github/workflows/deploy.yml` é disparado em `push` para `main` (e manualmente via `workflow_dispatch`):

1. `actions/checkout@v4` → `actions/setup-node@v4` (Node 22 com cache npm).
2. `npm ci` → `npm run build` com `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Repository variables) e `VITE_BASE_PATH=/gantty/`.
3. `actions/configure-pages@v5` → `actions/upload-pages-artifact@v3` (`dist`) → `actions/deploy-pages@v4`.
4. Permissões do workflow: `contents: read`, `pages: write`, `id-token: write`; ambiente `github-pages`; concorrência única (`group: pages`).

Configuração do repositório: Pages com origem **GitHub Actions** (aplicada via API `POST /repos/sgs-live/gantty/pages -f build_type=workflow`).

Variáveis do repositório:

| Nome | Conteúdo |
|---|---|
| `VITE_SUPABASE_URL` | `https://rdkvvigjmowtvhxqlrnp.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | chave pública legada `anon` do projeto (208 caracteres, prefixo `eyJ…`) |

Observações:
- O token do `gh` precisa do escopo `workflow` para enviar alterações em `.github/workflows` (autorizado via `gh auth refresh -h github.com -s workflow`; o escopo está ativo na conta `sgs-live`).
- A chave `sb_publishable_...` devolvida pelo CLI foi rejeitada pelo gateway do projeto (401); por isso a variável usa a chave `anon` legada. Nenhuma chave `service_role` é usada no frontend.
- O GitHub Actions emite um aviso não bloqueante de que versões de actions ainda direcionadas ao Node 20 executam em Node 24; o deploy conclui com sucesso.

### Verificação de um deploy

```bash
gh run list --repo sgs-live/gantty --limit 1
gh run watch <RUN_ID> --repo sgs-live/gantty --exit-status
curl -s -o /dev/null -w '%{http_code}' https://sgs-live.github.io/gantty/
```

O site é estático; o `index.html` referencia `/gantty/assets/index-*.js` e CSS, e as telas de cronograma/composição são chunks lazy (`SchedulePage-*.js`, `CompositionPage-*.js`, `tasks-*.js` / `tasks-*.css`). Como o roteamento é por hash (`#/…`), não é necessária configuração de fallback 404.

### Rollback

Reverter o commit problemático (`git revert <sha>` + `git push`) dispara novo deploy com o estado anterior; o Pages mantém o último artefato publicado até o novo deploy concluir.

## Supabase

### Vínculo e CLI

- CLI autenticado (`supabase projects list`) e diretório vinculado ao projeto (`supabase/.temp/*`, não versionado): `supabase link --project-ref rdkvvigjmowtvhxqlrnp`.
- Credencial do CLI armazenada no Gerenciador de Credenciais do Windows (alvo `Supabase CLI:supabase`) — nunca versionada.
- A API de gerenciamento foi usada apenas em leitura para diagnóstico e, nas mudanças aprovadas, para: configurar Auth (Phase 1), expor o schema `gantt` no PostgREST e aplicar as migrações SQL (Phases 2–5).

### PostgREST

```
db_schema = public, graphql_public, oraculo, knowledge_base, gantt
```

Alterado via `PATCH /v1/projects/rdkvvigjmowtvhxqlrnp/postgrest` acrescentando `gantt` ao valor existente (sem remover os schemas de outros sistemas). Após alterações de schema, executar `NOTIFY pgrst, 'reload schema'` (incluído nas migrações).

### Configuração de Auth

| Configuração | Valor |
|---|---|
| Site URL (`site_url`) | `https://sgs-live.github.io/gantty/` |
| Redirect URLs (`uri_allow_list`) | `https://sgs-live.github.io/gantty/**, http://localhost:5173/**` |
| Cadastro público (`disable_signup`) | `true` (mantido) |
| Login por e-mail/senha | habilitado |

Aplicado via `PATCH /v1/projects/<ref>/config/auth` preservando as demais configurações do projeto compartilhado.

### Recuperação e redefinição de senha

1. Usuário informa o e-mail em `#/forgot-password` → `supabase.auth.resetPasswordForEmail(email, { redirectTo: origin + base + '#/reset-password' })`.
2. O Supabase envia o e-mail (depende do SMTP configurado no projeto; `external_email_enabled = true`).
3. O link redireciona para `https://sgs-live.github.io/gantty/?code=…` com o fragmento `#/reset-password`. O `supabase-js` (PKCE + `detectSessionInUrl`) troca o código pela sessão usando o `code_verifier` salvo no `localStorage` do navegador que solicitou.
4. `ResetPasswordPage` valida a nova senha (mínimo 6 caracteres, confirmação), chama `updateUser({ password })`, encerra a sessão e orienta o login; links inválidos/expirados exibem mensagem com orientação de solicitar novo link no mesmo navegador.

Checklist de validação manual (requer acesso a uma caixa de entrada cadastrada): solicitar o link, abrir no mesmo navegador, definir nova senha e entrar com ela. Se o e-mail não chegar, conferir SMTP/limites no painel do Supabase (configuração do projeto compartilhado).

### Como aplicar novas migrações

O projeto Supabase é compartilhado e o histórico remoto de migrações tem centenas de versões de outros sistemas, que não existem no diretório local. Por isso `supabase db push` aborta com “Remote migration versions not found in local migrations directory”. O procedimento em uso faz o CLI espelhar esse histórico numa área temporária:

1. Criar o arquivo em `supabase/migrations/<timestamp>_<nome>.sql` (com `NOTIFY pgrest, 'reload schema'` ao final).
2. Montar a área temporária: copiar `supabase/.temp/{project-ref,linked-project.json,pooler-url,postgres-version}` e criar um arquivo **vazio** para cada versão remota do histórico (`supabase migration list` → coluna *Remote*), além da migração nova.
3. Conferir o plano: `supabase db push --workdir <temporário> --dry-run` — deve listar **apenas** a migração nova.
4. Aplicar: `supabase db push --workdir <temporário>` (o CLI conecta pelo pooler; o host direto `db.<ref>.supabase.co` só resolve em IPv6).
5. Remover a área temporária.
6. Regerar tipos: `supabase gen types typescript --project-id rdkvvigjmowtvhxqlrnp --schema gantt > src/types/database.types.ts`.
7. Reexecutar as suítes SQL (ver abaixo) e `npm run check`.

> Alternativa histórica: registrar as versões já aplicadas com `supabase migration repair --status applied <versões>` e aplicar o SQL pela API de gerenciamento (`POST /v1/projects/<ref>/database/query` com `BEGIN; … COMMIT;` e o token do CLI, que fica no Gerenciador de Credenciais do Windows, no alvo `Supabase CLI:supabase`).

## Testes

### Domínio (`npm test`)

```bash
npm test        # tsx scripts/check-domain.ts — 61 grupos de testes
npm run check   # lint + build + testes de domínio
```

Cobre: utilitários de data sem fuso; mapeamento de tarefas/resumo/marcos/cores para o SVAR; `applyMoveTask`/`applyIndentTask`/`applyReparentTask`; movimentação e redimensionamento no tempo; subárvore/posição/ordenação; detecção de duplicidade e ciclos de dependência; mapeamento de composição (grupos, namespace, visibilidade, cores, dependências internas, recolhimento); escala e linhas da linha do tempo (dimensionamento dinâmico, respiro à direita, alvo do elo); normalização do responsável (`NULL` quando vazio); selo de status derivado do progresso; rollup de progresso da tarefa; cor por atividade (parte concluída sólida, parte pendente translúcida).


### Suítes SQL

Os arquivos em `supabase/tests/` são modelos com marcadores (`__A_ID__`, `__B_ID__`, `__C_ID__`, `__A_EMAIL__`, `__B_EMAIL__`, `__C_EMAIL__`). Para executar:

1. Obter três usuários existentes (`select id, lower(email) from auth.users order by created_at limit 3`) — valores usados apenas em memória.
2. Substituir os marcadores no SQL do arquivo.
3. Executar via API de gerenciamento com `BEGIN; <sql preenchido>`; a última instrução retorna um JSON com `name`, `ok` e `detail` de cada caso; a transação termina em `ROLLBACK` (o script já inclui `rollback;`).
4. Conferir que as tabelas de negócio continuam sem resíduos.

Resultado da última execução: `phase2_rls_test.sql` 64/64, `phase4_duplicate_project_test.sql` 17/17, `phase5_composition_test.sql` 23/23 — **104/104**.

#### Runner automatizado

O procedimento acima pode ser automatizado. O runner `.test-harness/run-sql-tests.ps1` faz tudo: lê o token do CLI no Gerenciador de Credenciais do Windows (alvo `Supabase CLI:supabase`), escolhe os usuários de teste (A e B são as contas do projeto; C é o terceiro usuário com perfil), substitui os marcadores, envia o SQL pela API de gerenciamento e extrai o JSON dos casos.

```bash
pwsh -NoProfile -File .test-harness/run-sql-tests.ps1
```

Dois detalhes do runner:

- A API de gerenciamento devolve **apenas o resultado do último comando**. Por isso o runner troca a instrução final (`select ... from _gantt_test_results`) por um bloco `RAISE EXCEPTION`: a exceção carrega o JSON para fora da transação e, ao abortar, desfaz tudo — nada fica no banco (é o que substitui o `ROLLBACK`).
- Cada suíte usa um nome próprio de tabela temporária (`_gantt_test_results`, `_gantt_dup_results`, `_gantt_comp_results`); o runner detecta o nome no arquivo.

### Compartilhamento de ponta a ponta (API real)

```bash
$env:SERVICE_ROLE_KEY='<service_role>'   # so para montar/limpar os dados de teste
node .test-harness/run.mjs
```

A suíte (`.test-harness/run.mjs`, 76 casos em 9 grupos) fala com a API real usando a sessão de cada usuário — a RLS age exatamente como em produção. Ela cria seus próprios dados e os apaga no fim; o `service_role` serve só para limpar o que sobrou.

### Verificações de integridade do catálogo

Consultas úteis:

```sql
-- RLS habilitado nas 9 tabelas e contagem de políticas
select c.relname, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'gantt' and c.relkind = 'r' order by 1;
select count(*) from pg_policies where schemaname = 'gantt';        -- 30
-- Funções sem execução pública e sem grants para anon
select count(*) from information_schema.routine_privileges
 where routine_schema = 'gantt' and grantee = 'PUBLIC';            -- 0
select count(*) from information_schema.role_table_grants
 where table_schema = 'gantt' and grantee = 'anon';                -- 0
-- Perfis completos
select count(*) from auth.users u
  left join gantt.profiles p on p.id = u.id where p.id is null;    -- 0
```

## Diagnóstico rápido de problemas

| Sintoma | Causa provável / ação |
|---|---|
| Deploy falha com “refusing to allow an OAuth App to create or update workflow” | Token do `gh` sem escopo `workflow` → `gh auth refresh -h github.com -s workflow`. |
| Login retorna “E-mail ou senha inválidos” para usuário válido | Conferir se o usuário existe/está confirmado no Supabase Auth do projeto `rdkvvigjmowtvhxqlrnp` e a variável `VITE_SUPABASE_ANON_KEY` (deve ser a chave `anon` legada). |
| Requisição ao schema `gantt` retorna `permission denied for schema gantt` | Esperado para `anon`; usuários precisam estar autenticados. Conferir `db_schema` no PostgREST se for `authenticated`. |
| “Alterações pendentes” não somem | Verificar conexão; o autosave reenvia ao voltar `online` ou em “Tentar novamente”. Detalhes em `Configuração de rede` do navegador. |
| Nome no dashboard não aparece | Verificar `gantt.profiles` do usuário; o gatilho em `auth.users` mantém o perfil; rodar o backfill se necessário. |
| Composição não exibe um cronograma | O cronograma pode estar oculto (olho) ou sem atividades; grupos sem tarefas não são desenhados. |
| Aviso “Dados inválidos: verifique datas, nome, responsável e progresso da atividade” ao salvar | O banco recusou a linha (`tasks_responsible_name_check` exige `NULL` ou 1–200 caracteres; idem para datas, nome e progresso). O responsável em branco é gravado como `NULL` pelo app; se o aviso persistir, a atividade tem dado inválido no banco. |
| Anotação não aparece no modal | A lista vem de `gantt.annotations` (somente o autor edita/exclui); conferir se a atividade existe e se o usuário é editor do cronograma. |
| Elos de dependência somem ao recarregar | O salvamento grava atividades e dependências em fases independentes; se o aviso de erro continuar no cabeçalho, a dependência não foi gravada. |
| Erro `401` ao usar chave `sb_publishable_...` | Comportamento observado neste projeto; usar a chave `anon` legada já configurada. |

## Manutenção e propriedade

- O projeto Supabase é **compartilhado** com outros sistemas; a plataforma só acessa o schema `gantt` (mais o gatilho em `auth.users` e a configuração de Auth). Não alterar tabelas de `public` nem outros schemas.
- A configuração de Auth (`site_url`/redirects) é compartilhada: ao adicionar novos domínios, acrescentar à lista sem remover os existentes.
- Variáveis e chaves: nunca versionar `.env.local`; nunca embutir `service_role`; a chave pública pode ser exposta (é embutida no bundle por design) e todas as operações são protegidas por RLS.
- Desempenho: evitar novas dependências pesadas no bundle inicial; telas que usam SVAR devem permanecer em carregamento lazy.
