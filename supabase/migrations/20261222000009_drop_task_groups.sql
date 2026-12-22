-- =============================================================================
-- Fase 8 (continuação): remoção do conceito de "grupo".
--
-- A cor passa a ser da própria atividade: cada tarefa tem a sua cor e as
-- subtarefas usam o tom claro dela. O grupo deixa de existir no front, no
-- banco e no código:
--
--   * a tabela gantt.task_groups é removida (com políticas, índices e
--     gatilhos);
--   * as colunas gantt.tasks.group_id e gantt.tasks.group_name são removidas
--     (group_name era apenas o espelho legado do grupo);
--   * os gatilhos e funções de vínculo grupo ↔ atividade são removidos;
--   * a RPC duplicate_project deixa de copiar grupos e passa a copiar a cor
--     e o responsável de cada atividade.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Cor da atividade
--
-- Antes de remover os grupos, a cor de cada atividade é fixada:
--   * a tarefa raiz recebe a cor do grupo a que pertencia (ou uma cor da paleta);
--   * as subtarefas recebem a cor da sua tarefa raiz.
-- Com isso, nenhuma atividade fica sem cor ao remover o grupo.
-- -----------------------------------------------------------------------------
with recursive lineage as (
  select t.id,
         t.id as root_id,
         t.project_id
    from gantt.tasks t
   where t.parent_id is null
  union all
  select t.id,
         l.root_id,
         t.project_id
    from gantt.tasks t
    join lineage l on l.id = t.parent_id
)
, root_colors as (
  select l.root_id,
         l.project_id,
         coalesce(
           (select g.color
              from gantt.task_groups g
              join gantt.tasks rt on rt.group_id = g.id
             where rt.id = l.root_id),
           (array['#2563eb','#16a34a','#d97706','#dc2626','#7c3aed','#0891b2','#db2777','#475569'])[
             1 + ((row_number() over (partition by l.project_id order by l.root_id) - 1) % 8)
           ]
         ) as color
    from lineage l
   group by l.root_id, l.project_id
)
update gantt.tasks t
   set color = r.color
  from lineage l
  join root_colors r on r.root_id = l.root_id
 where t.id = l.id
   and (t.color is null or t.color !~* '^#[0-9a-f]{6}$');

-- As subtarefas ficam com a cor da sua tarefa raiz.
with recursive lineage as (
  select t.id, t.id as root_id, t.project_id
    from gantt.tasks t
   where t.parent_id is null
  union all
  select t.id, l.root_id, t.project_id
    from gantt.tasks t
    join lineage l on l.id = t.parent_id
)
update gantt.tasks t
   set color = r.color
  from lineage l
  join gantt.tasks r on r.id = l.root_id
 where t.id = l.id
   and t.id <> l.root_id;

alter table gantt.tasks
  drop constraint if exists tasks_color_check;
alter table gantt.tasks
  add constraint tasks_color_check check (color is not null and color ~* '^#[0-9a-f]{6}$');

-- -----------------------------------------------------------------------------
-- Remoção das colunas de grupo da atividade
-- -----------------------------------------------------------------------------
drop trigger if exists tasks_sync_group on gantt.tasks;
drop function if exists gantt.sync_task_group();

alter table gantt.tasks drop column if exists group_name;
alter table gantt.tasks drop column if exists group_id;

-- -----------------------------------------------------------------------------
-- Remoção da tabela de grupos
-- -----------------------------------------------------------------------------
drop trigger if exists task_groups_clear_tasks on gantt.task_groups;
drop trigger if exists task_groups_rename_tasks on gantt.task_groups;
drop trigger if exists task_groups_set_updated_at on gantt.task_groups;
drop function if exists gantt.clear_tasks_group_on_delete();
drop function if exists gantt.rename_tasks_group();
drop table if exists gantt.task_groups;

-- -----------------------------------------------------------------------------
-- duplicate_project: copia a cor e o responsável, sem grupos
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

  with task_map as (
    select t.id as old_id, gen_random_uuid() as new_id
      from gantt.tasks t
     where t.project_id = p_project_id
  ),
  inserted_tasks as (
    insert into gantt.tasks (
      id, project_id, parent_id, name, description, start_date, end_date,
      progress, color, position, is_milestone, responsible_name
    )
    select
      m.new_id, v_new_id, pm.new_id, t.name, t.description, t.start_date, t.end_date,
      t.progress, t.color, t.position, t.is_milestone, t.responsible_name
    from gantt.tasks t
    join task_map m on m.old_id = t.id
    left join task_map pm on pm.old_id = t.parent_id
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
