-- =============================================================================
-- Fase 9 — Anotações das atividades
--
-- Cada anotação é um registro próprio da atividade, com autor (o usuário
-- logado), data e texto. Apenas o autor edita ou exclui a própria anotação;
-- os demais autenticados apenas leem.
-- =============================================================================

create table if not exists gantt.annotations (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references gantt.tasks(id) on delete cascade,
  author_id uuid not null references gantt.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists annotations_task_created_idx
  on gantt.annotations (task_id, created_at desc);

create trigger annotations_set_updated_at
before update on gantt.annotations
for each row execute function gantt.set_updated_at();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table gantt.annotations enable row level security;

-- Leitura: todos os autenticados (as atividades são visíveis para todos).
create policy annotations_select_authenticated on gantt.annotations
  for select to authenticated using (true);

-- Criação: o autor é quem está logado e é editor do cronograma da atividade.
create policy annotations_insert_editors on gantt.annotations
  for insert to authenticated with check (
    author_id = (select auth.uid())
    and exists (
      select 1
        from gantt.tasks t
       where t.id = annotations.task_id
         and gantt.is_project_editor(t.project_id)
    )
  );

-- Edição e exclusão: somente o autor da anotação.
create policy annotations_update_author on gantt.annotations
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create policy annotations_delete_author on gantt.annotations
  for delete to authenticated using (author_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Privilégios
-- -----------------------------------------------------------------------------
grant select on gantt.annotations to authenticated;
grant insert, update, delete on gantt.annotations to authenticated;

notify pgrst, 'reload schema';
