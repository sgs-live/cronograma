# Banco de dados — schema `gantt`

Projeto Supabase: `rdkvvigjmowtvhxqlrnp` (compartilhado com outros sistemas). Todos os objetos da plataforma ficam no schema dedicado **`gantt`**, exposto ao PostgREST (`db_schema = public, graphql_public, oraculo, knowledge_base, gantt`) e acessado pelo frontend com `db: { schema: 'gantt' }` (cabeçalho `Accept-Profile: gantt`).

## Diagrama de relacionamentos

```
auth.users 1───1 gantt.profiles
gantt.profiles 1───N gantt.projects            (owner_id, on delete cascade)
gantt.projects 1───N gantt.compositions        N───1 gantt.profiles (owner_id)
gantt.projects 1───N gantt.tasks               (project_id, on delete cascade)
gantt.tasks   1───N gantt.tasks                (parent_id → (project_id, id), on delete cascade)
gantt.projects 1───N gantt.dependencies        (predecessor_id/successor_id → tasks(project_id, id))
gantt.tasks   1───N gantt.annotations          (task_id → tasks(id), on delete cascade)
gantt.profiles 1───N gantt.annotations         (author_id → profiles(id), on delete cascade)
gantt.projects N───N gantt.compositions        via gantt.composition_projects
gantt.projects 1───N gantt.project_editors     N───1 gantt.profiles (user_id)
gantt.compositions 1───N gantt.composition_editors N───1 gantt.profiles (user_id)
```

## Tabelas

### `gantt.profiles`
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | FK → `auth.users(id) ON DELETE CASCADE` |
| display_name | text not null | check `char_length ≤ 200`; nunca vazio na prática (fallback “Usuário”) |
| email | text | minúsculo, sincronizado por gatilho |
| created_at / updated_at | timestamptz | `updated_at` via gatilho `profiles_set_updated_at` |

- Backfill: todos os usuários existentes de `auth.users` (104 no momento da implantação).
- Gatilho `gantt_on_auth_user_change` em `auth.users` (AFTER INSERT OR UPDATE OF email): cria o perfil com nome a partir de `raw_user_meta_data` (`full_name` → `name` → `nome` → prefixo do e-mail → “Usuário”) e mantém o e-mail sincronizado.

### `gantt.projects` (cronogramas)
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | `gen_random_uuid()` |
| owner_id | uuid not null | FK → `gantt.profiles(id) ON DELETE CASCADE`; imutável (gatilho `projects_prevent_owner_change`) |
| name | text not null | check `1 ≤ length(btrim(name)) ≤ 200` |
| description | text not null default `''` | |
| settings | jsonb not null default `'{}'` | configurações de apresentação futuras |
| created_at / updated_at | timestamptz | `updated_at` via gatilho |

- Índice: `projects_owner_id_idx (owner_id)`.
- Triggers: `projects_set_updated_at`, `projects_prevent_owner_change`.

### `gantt.tasks` (atividades, subtarefas e marcos)
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| project_id | uuid not null | FK → `projects(id) ON DELETE CASCADE` |
| parent_id | uuid | FK composta `(project_id, parent_id) → tasks(project_id, id) ON DELETE CASCADE` (pai do mesmo cronograma) |
| name | text not null | check `1 ≤ length(btrim(name)) ≤ 300` |
| description | text not null default `''` | |
| start_date / end_date | date | datas inclusivas (`YYYY-MM-DD`); `end_date IS NULL OR start_date IS NULL OR end_date ≥ start_date` |
| progress | smallint not null default 0 | check 0–100 |
, **obrigatória**); a subtarefa usa o tom claro da tarefa |
| responsible_name | text | responsável pela atividade (lista de nomes separados por `;`, `≤ 500`); é de cada atividade (a subtarefa tem o seu) |
| sector_name | text | setor da atividade (lista de nomes separados por `;`, `≤ 500`); pertence à **atividade** (a tarefa de raiz) e é exibido sobre a barra da tarefa |
| position | integer not null default 0 | ordem entre irmãos |
| is_milestone | boolean not null default false | marco: `start_date` obrigatória e `end_date` nula ou igual à inicial |
| created_at / updated_at | timestamptz | `updated_at` via gatilho |

- Restrições: `tasks_project_id_id_key UNIQUE(project_id, id)`, `tasks_parent_not_self_check`, `tasks_dates_check`, `tasks_milestone_check`, `tasks_color_check`, `tasks_responsible_name_check`, `tasks_sector_name_check`.
- Índices: `tasks_project_parent_position_idx (project_id, parent_id, position)`, `tasks_parent_id_idx (parent_id)`.
- Gatilho `tasks_prevent_parent_cycle` (BEFORE INSERT/UPDATE de parent_id/project_id): percorre a cadeia de pais e rejeita `task_parent_cycle`; limite de profundidade 1000 (`task_hierarchy_too_deep`).
- **Cores**: a cor pertence à tarefa; a subtarefa registra a cor da sua tarefa raiz e é desenhada no tom claro dela, o que agrupa as subtarefas de uma mesma tarefa por cor.
- A cor da subtarefa é o tom claro da cor da tarefa à qual pertence.
### `gantt.dependencies`
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| project_id | uuid not null | FK → `projects(id) ON DELETE CASCADE` |
| predecessor_id / successor_id | uuid not null | FKs compostas `(project_id, id) → tasks(project_id, id) ON DELETE CASCADE` |
| type | text not null default `'FS'` | check `FS, SS, FF, SF` (UI usa FS; mapeamento pronto para os demais) |
| lag | integer not null default 0 | |
| created_at | timestamptz | |

- Restrições: `UNIQUE(predecessor_id, successor_id)`, `predecessor_id <> successor_id`.
- Índices por `project_id`, `predecessor_id` e `successor_id`.
- Gatilho `dependencies_prevent_cycle` (BEFORE INSERT/UPDATE de predecessor/successor/project): verifica com CTE recursiva se já existe caminho de `successor_id` até `predecessor_id`; rejeita `dependency_cycle` e `dependency_self_reference`. Também garante, via FK composta, que ambas as tarefas pertencem ao mesmo cronograma.

### `gantt.annotations` (anotações das atividades)
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| task_id | uuid not null | FK → `tasks(id) ON DELETE CASCADE` |
| author_id | uuid not null | FK → `profiles(id) ON DELETE CASCADE` (autor = usuário logado) |
| body | text not null | check `1 ≤ length(btrim(body)) ≤ 2000` |
| created_at / updated_at | timestamptz | `updated_at` via gatilho |

- Índice `annotations_task_created_idx (task_id, created_at desc)` — a lista do modal vem da mais recente para a mais antiga.
- Gatilho `annotations_set_updated_at` (BEFORE UPDATE).
- Permissões: todos os autenticados leem; a criação exige `author_id = auth.uid()` e que o usuário seja editor do cronograma da atividade; **edição e exclusão são exclusivas do autor**.

### `gantt.compositions`
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid not null | FK → `profiles(id) ON DELETE CASCADE`; imutável (gatilho `compositions_prevent_owner_change`) |
| name | text not null | check `1 ≤ length(btrim(name)) ≤ 200` |
| description | text not null default `''` | |
| settings | jsonb not null default `'{}'` | |
| created_at / updated_at | timestamptz | `updated_at` via gatilho |

- Índice `compositions_owner_id_idx`.

### `gantt.composition_projects`
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| composition_id | uuid not null | FK → `compositions(id) ON DELETE CASCADE` |
| project_id | uuid not null | FK → `projects(id) ON DELETE CASCADE` |
| display_order | integer not null default 0 | ordem dos cronogramas na linha do tempo |
| color | text | cor de identificação do cronograma na composição |
| visible | boolean not null default true | visibilidade persistida |
| created_at | timestamptz | |

- `UNIQUE(composition_id, project_id)`; índices `(composition_id, display_order)` e `(project_id)`.

### `gantt.project_editors` / `gantt.composition_editors`
| Coluna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| project_id / composition_id | uuid not null | FK → entidade ON DELETE CASCADE |
| user_id | uuid not null | FK → `profiles(id) ON DELETE CASCADE` (vínculo ao usuário real do Auth) |
| authorized_email | text not null | sempre minúsculo (`check authorized_email = lower(btrim(...))`) |
| granted_by | uuid not null | FK → `profiles(id)` — quem concedeu (proprietário) |
| created_at | timestamptz | data da concessão |
| revoked_at | timestamptz | data da revogação (nula enquanto ativa) |
| revoked_by | uuid | FK → `profiles(id) ON DELETE SET NULL` |

- Índice único parcial `(project_id, user_id) WHERE revoked_at IS NULL` (e equivalente para composições): impede autorização ativa duplicada e permite histórico de revogações/reconcessões.
- Índice `(user_id) WHERE revoked_at IS NULL` para listar “compartilhados comigo”.
- Sem grants de escrita direta para `authenticated`: criação/revogação somente pelas RPCs.

## Funções (18)

| Função | Tipo | Descrição / regras |
|---|---|---|
| `set_updated_at()` | trigger | Atualiza `updated_at`. Sem execução pública. |
| `prevent_owner_change()` | trigger | Rejeita alteração de `owner_id` (`owner_immutable`, código 22023). |
| `prevent_parent_cycle()` | trigger (SECURITY DEFINER) | Impede ciclo na hierarquia de tarefas. |
| `prevent_nested_subtasks()` | trigger (SECURITY DEFINER) | Impede um terceiro nível: só atividade de raiz (sem pai) recebe subtarefas (`task_nested_subtask`, código 23514). |
| `prevent_dependency_cycle()` | trigger (SECURITY DEFINER) | Impede ciclo (direto ou indireto) em dependências. |
| `handle_auth_user_change()` | trigger em `auth.users` (SECURITY DEFINER) | Cria/atualiza perfil a partir dos metadados do usuário Auth. |
| `is_project_editor(p_project_id uuid)` | SQL stable, SECURITY DEFINER | Verdadeiro se `auth.uid()` é proprietário ou editor ativo. Usada nas políticas RLS. Executável por `authenticated`/`service_role`. |
| `is_composition_editor(p_composition_id uuid)` | idem | Equivalente para composições. |
| `grant_project_editor(p_project_id uuid, p_email text)` | plpgsql SECURITY DEFINER | Somente proprietário. Normaliza o e-mail; valida formato; busca `auth.users` por `lower(email)`; rejeita inexistente (`email_not_registered`), a si mesmo (`cannot_grant_self`) e duplicidade ativa (`already_editor`). Garante o perfil e insere a autorização com `granted_by = auth.uid()`. Retorna JSON com id, user_id, display_name, authorized_email, created_at. |
| `revoke_project_editor(p_project_id uuid, p_user_id uuid)` | plpgsql SECURITY DEFINER | Somente proprietário. Preenche `revoked_at`/`revoked_by` na autorização ativa; retorna se havia algo para revogar. |
| `list_project_editors(p_project_id uuid)` | plpgsql stable SECURITY DEFINER | Somente proprietário. Retorna editores ativos (editor_user_id, display_name, authorized_email, created_at). |
| `grant_composition_editor`, `revoke_composition_editor`, `list_composition_editors` | idem | Equivalentes para composições (`not_composition_owner` etc.). |
| `duplicate_project(p_project_id uuid)` | plpgsql SECURITY DEFINER | Qualquer autenticado. Copia o cronograma (nome + “ (cópia)”, descrição, settings) como novo proprietário `auth.uid()`, e em uma única instrução com CTEs de modificação copia todas as tarefas (novos UUIDs, hierarquia, cor e responsável remapeados) e as dependências (remapeadas para os novos IDs das tarefas). Não copia editores. Retorna o UUID da cópia. |
| `create_composition(p_name text, p_description text, p_project_ids uuid[])` | plpgsql SECURITY DEFINER | Qualquer autenticado. Valida nome (1–200), remove duplicados preservando a ordem de seleção, exige ≥ 2 cronogramas distintos (`composition_requires_two_projects`), valida existência de todos (`project_not_found`), cria a composição e os vínculos com `display_order` sequencial e paleta de 8 cores. Retorna o UUID da composição. |

Todas as funções `SECURITY DEFINER` usam `set search_path = ''` com objetos totalmente qualificados. Privilégios: `REVOKE ALL` de `PUBLIC`/`anon`/`authenticated` e `GRANT EXECUTE` apenas das funções públicas necessárias a `authenticated` (e `service_role`); funções de gatilho e auxiliares internas não são executáveis por `PUBLIC` (`public_function_exec = 0`).

## Row Level Security (34 políticas)

RLS habilitado nas 9 tabelas.

| Tabela | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | authenticated (todas) | — (somente gatilho) | próprio (`id = auth.uid()`); grant apenas da coluna `display_name` | — |
| projects | authenticated (todos) | `owner_id = auth.uid()` | `is_project_editor(id)` (USING e WITH CHECK) | `owner_id = auth.uid()` |
| tasks | authenticated | `is_project_editor(project_id)` | `is_project_editor(project_id)` | `is_project_editor(project_id)` |
| dependencies | authenticated | `is_project_editor(project_id)` | `is_project_editor(project_id)` | `is_project_editor(project_id)` |
| annotations | authenticated | autor = `auth.uid()` **e** `is_project_editor` do cronograma da atividade | somente o autor (`author_id = auth.uid()`) | somente o autor (`author_id = auth.uid()`) |
| compositions | authenticated | `owner_id = auth.uid()` | `is_composition_editor(id)` | `owner_id = auth.uid()` |
| composition_projects | authenticated | `is_composition_editor(composition_id)` | `is_composition_editor(composition_id)` | `is_composition_editor(composition_id)` |
| project_editors | proprietário do cronograma **ou** o próprio usuário (`user_id = auth.uid()`) | — (somente RPC) | — (somente RPC) | — (somente RPC) |
| composition_editors | proprietário da composição **ou** o próprio usuário | — (somente RPC) | — (somente RPC) | — (somente RPC) |

Contagem por tabela: profiles 2, projects 4, tasks 4, dependencies 4, annotations 4, compositions 4, composition_projects 4, project_editors 2, composition_editors 2 = **30**.

### Matriz de permissões (visão de produto)

| Operação | Proprietário | Editor autorizado | Demais autenticados |
|---|---|---|---|
| Visualizar cronograma/tarefas/dependências | Sim | Sim | Sim |
| Criar/editar/excluir tarefas e dependências | Sim | Sim | Não |
| Editar dados do cronograma | Sim | Sim | Não |
| Excluir cronograma | Sim | Não | Não |
| Gerenciar editores | Sim | Não | Não |
| Alterar `owner_id` | Não (imutável) | Não | Não |
| Duplicar cronograma (cópia própria) | Sim | Sim | Sim |
| Criar composição (própria) | Sim | Sim | Sim |
| Visualizar composição | Sim | Sim | Sim |
| Editar configuração da composição | Sim | Sim | Não |
| Excluir composição / gerenciar seus editores | Sim | Não | Não |
| Editar cronogramas de origem a partir da composição | Depende da permissão em cada cronograma | Depende | Depende |

### Privilégios

- `REVOKE ALL ON ALL TABLES IN SCHEMA gantt FROM public, anon, authenticated`.
- `GRANT SELECT` em todas as tabelas para `authenticated`; `GRANT INSERT, UPDATE, DELETE` em `projects, tasks, dependencies, annotations, compositions, composition_projects`; `GRANT UPDATE (display_name)` em `profiles`; tabelas de editores somente `SELECT` (escrita via RPC).
- `service_role`: `ALL` em tabelas e funções (administração; nunca usado no frontend).
- `anon`: sem `USAGE` no schema e sem grants em tabelas/funções (bloqueado inclusive em RPCs).

## Códigos de erro lançados pelo banco (traduzidos na UI)

`not_authenticated`, `project_not_found`, `composition_not_found`, `not_project_owner`, `not_composition_owner`, `invalid_email`, `email_not_registered`, `cannot_grant_self`, `already_editor`, `owner_immutable`, `task_parent_cycle`, `task_hierarchy_too_deep`, `dependency_self_reference`, `dependency_cycle`, `composition_requires_two_projects`, `invalid_name`.

## Migrações

| Arquivo | Conteúdo |
|---|---|
| `20261222000001_init_gantt.sql` | Schema, 8 tabelas, funções/triggers de integridade, RPCs de editores de cronograma e composição, backfill e gatilho de perfis, RLS (24 políticas), privilégios. |
| `20261222000002_editors_select_own.sql` | Políticas `project_editors_select_own` e `composition_editors_select_own` (cada usuário lê as próprias autorizações) → 26 políticas. |
| `20261222000003_duplicate_project.sql` | RPC `duplicate_project`. |
| `20261222000004_create_composition.sql` | RPC `create_composition`. |
| `20261222000005_add_task_group.sql` | Coluna `group_name` (rótulo textual do grupo) em `tasks` — removida depois pela `…0009`. |
| `20261222000006_add_task_groups.sql` | Tabela `task_groups` (grupo como entidade, com nome e cor), FK `tasks.group_id`, RLS (4 políticas), gatilhos de vínculo, backfill dos grupos existentes e `duplicate_project` copiando os grupos — tudo removido pela `…0009`. |
| `20261222000007_fix_group_unlink.sql` | Correção de `clear_tasks_group_on_delete` (gatilho removido pela `…0009`). |
| `20261222000008_gantt_board_views.sql` | Coluna `tasks.responsible_name` (responsável da atividade, texto livre) com check de tamanho; `tasks.color` deixa de ser legada e passa a ser a cor explícita da atividade, com check de formato hexadecimal e limpeza dos valores antigos; `duplicate_project` passa a copiar responsável e cor. |
| `20261222000009_drop_task_groups.sql` | **Remoção do grupo**: fixa a cor de cada atividade (a tarefa raiz recebe a cor do grupo a que pertencia, as subtarefas recebem a cor da sua raiz), torna `tasks.color` obrigatória, remove as colunas `tasks.group_id` e `tasks.group_name`, remove a tabela `gantt.task_groups` com seus gatilhos e funções, e reescreve `duplicate_project` sem grupos. |
| `20261223000001_add_annotations.sql` | Tabela `gantt.annotations` (anotações das atividades: autor, texto, data), índice por atividade+data, gatilho de `updated_at`, RLS (4 políticas — leitura por todos os autenticados, criação pelo autor que seja editor do cronograma, edição e exclusão só pelo autor) e privilégios. |
| `20261227000001_add_task_sector.sql` | Coluna `tasks.sector_name` (setor da atividade, lista de nomes separados por `;`) com check de tamanho; o limite do responsável sobe de 200 para 500 caracteres (os dois campos aceitam várias etiquetas); `duplicate_project` passa a copiar o setor. |
| `20261227000002_move_responsible_to_sector.sql` | **Correção dos dados**: nas atividades de raiz (`parent_id` nulo), o texto de "Responsável" era, na verdade, o setor — ele passa para `sector_name` e o responsável fica vazio. As subtarefas mantêm o seu responsável. A ordem dos nomes é preservada e o texto passa a usar ponto e vírgula. |
| `20261231000001_revoke_public_nested_subtasks.sql` | **Privilégio**: a função de gatilho `prevent_nested_subtasks` (criada na Fase 9) ficou com o `EXECUTE` default para `PUBLIC`, ao contrário das funções irmãs da Fase 2. A execução pública é revogada de `public`, `anon` e `authenticated`, e o `service_role` mantem o acesso — a verificação de integridade do catálogo volta a zero funções com execução para `PUBLIC`. O gatilho continua valendo: a função só é chamada por ele. |

As migrações foram aplicadas pela API de gerenciamento do Supabase (endpoint SQL) dentro de transações (`BEGIN … COMMIT`). O CLI está vinculado ao projeto (`supabase link --project-ref rdkvvigjmowtvhxqlrnp`), mas `supabase db push` não funciona neste projeto compartilhado: o histórico de migrações do banco contém as versões de outros sistemas, que não existem no diretório local, e o CLI aborta com “Remote migration versions not found in local migrations directory”. Procedimento em uso (ver [OPERACAO_E_PUBLICICAO.md](OPERACAO_E_PUBLICICAO.md)): espelhar o histórico remoto numa área temporária (uma pasta vazia por versão remota) e rodar `supabase db push --workdir <temporário>` — o plano lista só a migração nova. Alternativa: registrar as versões já aplicadas com `supabase migration repair --status applied <versões>` e aplicar a nova migração pela API de gerenciamento com o token do CLI; ao final, registrar também a nova versão com `supabase migration repair --status applied`. Para um novo ambiente, aplique os arquivos em ordem.


## Tipos TypeScript

```bash
supabase gen types typescript --project-id rdkvvigjmowtvhxqlrnp --schema gantt > src/types/database.types.ts
```

Arquivo versionado: `src/types/database.types.ts` (inclui tabelas, funções e relações do schema `gantt`).

## Testes SQL (104 casos)

| Arquivo | Casos | Escopo |
|---|---|---|
| `supabase/tests/phase2_rls_test.sql` | 64 | CRUD do proprietário; editor autorizado; usuário sem permissão; RLS de perfis; grants; RPCs de editores (normalização de e-mail, inexistente, inválido, auto-concessão, duplicidade, revogação/reconcessão); leitura de autorizações (próprias × proprietário × terceiros); integridade de datas/marcos/hierarquia/dependências; ciclos diretos e indiretos; dependência entre projetos; composições e independência de permissões; exclusão em cascata. |
| `supabase/tests/phase4_duplicate_project_test.sql` | 17 | Cópia de metadados/ordem/cores; hierarquia e dependências remapeadas; sem herdar editores; independência original × cópia; duas cópias com IDs distintos; proprietário do original não edita a cópia; projeto vazio; projeto inexistente. |
| `supabase/tests/phase5_composition_test.sql` | 23 | Criação atômica, ordenação, deduplicação, validações, permissões de leitor/editor, concessão/revogação, vínculos, exclusão em cascata. |

Os testes são modelos (`__A_ID__`, `__B_ID__`, `__C_ID__`, `__A_EMAIL__`, `__B_EMAIL__`, `__C_EMAIL__`) substituídos em tempo de execução pelos IDs/e-mails de três usuários reais existentes. Cada suíte roda em `BEGIN … ROLLBACK` (nenhum dado de teste persiste). Resultado da última execução: **64/64, 17/17 e 23/23**; tabelas de negócio com 0 linhas; `profiles` = 104; `missing_profiles` = 0; `invalid_fk_count` = 0. Ver [OPERACAO_E_PUBLICACAO.md](OPERACAO_E_PUBLICACAO.md) para o procedimento.
