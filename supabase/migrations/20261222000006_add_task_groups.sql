-- =============================================================================
-- Fase 7: grupos como entidades de primeira classe
--
-- O grupo deixa de ser um texto livre na atividade e passa a ter registro
-- próprio (gantt.task_groups), com nome e cor definidos em um único lugar.
-- A cor de uma atividade passa a vir sempre do grupo a que ela pertence.
--
-- Compatibilidade: a coluna legada gantt.tasks.group_name é mantida apenas
-- como espelho do grupo (mantida por gatilho), para que clientes antigos
-- continuem funcionando durante a publicação da nova interface.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- task_groups (grupos do cronograma)
-- -----------------------------------------------------------------------------
create table if not exists gantt.task_groups (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references gantt.projects(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  color text not null default '#64748b' check (color ~* '^#[0-9a-f]{6}$'),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_groups_project_name_unique unique (project_id, name),
  constraint task_groups_project_id_id_key unique (project_id, id)
);

create index if not exists task_groups_project_idx on gantt.task_groups (project_id, position);

drop trigger if exists task_groups_set_updated_at on gantt.task_groups;
create trigger task_groups_set_updated_at
before update on gantt.task_groups
for each row execute function gantt.set_updated_at();

-- -----------------------------------------------------------------------------
-- tasks: vínculo com o grupo
-- -----------------------------------------------------------------------------
alter table gantt.tasks add column if not exists group_id uuid;

create index if not exists tasks_project_group_idx on gantt.tasks (project_id, group_id);

alter table gantt.tasks drop constraint if exists tasks_project_group_fk;
alter table gantt.tasks add constraint tasks_project_group_fk
  foreign key (project_id, group_id)
  references gantt.task_groups (project_id, id)
  on delete no action;

-- -----------------------------------------------------------------------------
-- Gatilhos de vínculo
--
-- sync_task_group:
--   * resolve o grupo pelo nome quando a atividade referencia apenas o rótulo
--     legado (clientes antigos seguem funcionando);
--   * mantém o rótulo legado em sincronia com o grupo.
--
-- clear_tasks_group_on_delete:
--   * ao excluir um grupo, as atividades dele ficam sem grupo (o vínculo é
--     removido antes da checagem da chave estrangeira).
-- -----------------------------------------------------------------------------
create or replace function gantt.sync_task_group()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.group_id is null and new.group_name is not null and btrim(new.group_name) <> '' then
    select tg.id into new.group_id
      from gantt.task_groups tg
     where tg.project_id = new.project_id
       and tg.name = btrim(new.group_name)
     limit 1;
  end if;

  if new.group_id is not null then
    select tg.name into new.group_name
      from gantt.task_groups tg
     where tg.id = new.group_id;
  elsif tg_op = 'UPDATE' and old.group_id is not null then
    new.group_name := null;
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_sync_group on gantt.tasks;
create trigger tasks_sync_group
before insert or update on gantt.tasks
for each row execute function gantt.sync_task_group();

create or replace function gantt.clear_tasks_group_on_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update gantt.tasks
     set group_id = null
   where group_id = old.id;
  return old;
end;
$$;

drop trigger if exists task_groups_clear_tasks on gantt.task_groups;
create trigger task_groups_clear_tasks
before delete on gantt.task_groups
for each row execute function gantt.clear_tasks_group_on_delete();

create or replace function gantt.rename_tasks_group()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update gantt.tasks
     set group_name = new.name
   where group_id = new.id;
  return new;
end;
$$;

drop trigger if exists task_groups_rename_tasks on gantt.task_groups;
create trigger task_groups_rename_tasks
after update of name on gantt.task_groups
for each row execute function gantt.rename_tasks_group();

-- -----------------------------------------------------------------------------
-- Migração dos dados existentes
--
-- Cada rótulo de grupo já usado vira um grupo do cronograma. A cor vem da
-- cor que as atividades do grupo já tinham; quando não havia, usa a paleta
-- padrão (mesma ordem da paleta da interface).
-- -----------------------------------------------------------------------------
with legacy as (
  select
    t.project_id,
    btrim(t.group_name) as name,
    min(t.color) filter (where t.color ~* '^#[0-9a-f]{6}$') as color,
    min(t.created_at) as first_seen
  from gantt.tasks t
  where t.group_name is not null and btrim(t.group_name) <> ''
  group by t.project_id, btrim(t.group_name)
),
numbered as (
  select
    l.*,
    row_number() over (partition by l.project_id order by l.first_seen, l.name) as rn
  from legacy l
)
insert into gantt.task_groups (project_id, name, color, position)
select
  n.project_id,
  n.name,
  coalesce(
    n.color,
    (array['#2563eb','#16a34a','#d97706','#dc2626','#7c3aed','#0891b2','#db2777','#475569'])[1 + ((n.rn - 1) % 8)]
  ),
  (n.rn - 1)::integer
from numbered n
on conflict (project_id, name) do nothing;

update gantt.tasks t
   set group_id = g.id
  from gantt.task_groups g
 where g.project_id = t.project_id
   and g.name = btrim(t.group_name)
   and t.group_name is not null
   and t.group_id is null;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table gantt.task_groups enable row level security;

create policy task_groups_select_authenticated on gantt.task_groups
  for select to authenticated using (true);
create policy task_groups_insert_editors on gantt.task_groups
  for insert to authenticated with check (gantt.is_project_editor(project_id));
create policy task_groups_update_editors on gantt.task_groups
  for update to authenticated
  using (gantt.is_project_editor(project_id))
  with check (gantt.is_project_editor(project_id));
create policy task_groups_delete_editors on gantt.task_groups
  for delete to authenticated using (gantt.is_project_editor(project_id));

-- -----------------------------------------------------------------------------
-- Privilégios (mínimos necessários; RLS restringe as linhas)
-- -----------------------------------------------------------------------------
grant select on gantt.task_groups to authenticated;
grant insert, update, delete on gantt.task_groups to authenticated;
grant all on gantt.task_groups to service_role;

-- -----------------------------------------------------------------------------
-- duplicate_project: a cópia também duplica os grupos e refaz o vínculo
-- -----------------------------------------------------------------------------
create or replace function gantt.duplicate_project(p_project_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_source gantt.projects%rowtype;
  v_new_id uuid := gen_random_uuid();
  v_name text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_source
    from gantt.projects p
   where p.id = p_project_id;
  if not found then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;

  v_name := left(btrim(v_source.name), 193) || ' (cópia)';

  insert into gantt.projects (id, owner_id, name, description, settings)
  values (v_new_id, v_uid, v_name, v_source.description, v_source.settings);

  with group_map as (
    select g.id as old_id, gen_random_uuid() as new_id
      from gantt.task_groups g
     where g.project_id = p_project_id
  ),
  inserted_groups as (
    insert into gantt.task_groups (id, project_id, name, color, position)
    select gm.new_id, v_new_id, g.name, g.color, g.position
      from gantt.task_groups g
      join group_map gm on gm.old_id = g.id
     where g.project_id = p_project_id
    returning id
  ),
  task_map as (
    select t.id as old_id, gen_random_uuid() as new_id
      from gantt.tasks t
     where t.project_id = p_project_id
  ),
  inserted_tasks as (
    insert into gantt.tasks (
      id, project_id, parent_id, name, description, start_date, end_date,
      progress, color, position, is_milestone, group_id
    )
    select
      m.new_id, v_new_id, pm.new_id, t.name, t.description, t.start_date, t.end_date,
      t.progress, t.color, t.position, t.is_milestone, ig.id
    from gantt.tasks t
    join task_map m on m.old_id = t.id
    left join task_map pm on pm.old_id = t.parent_id
    left join group_map gm on gm.old_id = t.group_id
    left join inserted_groups ig on ig.id = gm.new_id
    where t.project_id = p_project_id
    returning id
  )
  insert into gantt.dependencies (id, project_id, predecessor_id, successor_id, type, lag)
  select gen_random_uuid(), v_new_id, mp.new_id, ms.new_id, d.type, d.lag
    from gantt.dependencies d
    join task_map mp on mp.old_id = d.predecessor_id
    join task_map ms on ms.old_id = d.successor_id
    join inserted_tasks itp on itp.id = mp.new_id
    join inserted_tasks its on its.id = ms.new_id
   where d.project_id = p_project_id;

  return v_new_id;
end;
$$;

notify pgrst, 'reload schema';
