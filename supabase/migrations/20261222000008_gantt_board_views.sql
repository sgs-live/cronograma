-- =============================================================================
-- Fase 8: visão de cronograma em três graus (diária, semanal, mensal)
--
-- O editor deixa de usar a grade do SVAR e passa a ter um gra��ico próprio,
-- com três níveis de visualização:
--
--   * diária  — apenas as subtarefas, agrupadas por cor da tarefa;
--   * semanal — tarefas com linha própria e subtarefas sob a linha (imagem);
--   * mensal  — apenas as tarefas.
--
-- Mudanças no banco:
--   1. tasks.responsible_name: responsável da tarefa (texto livre), exibido na
--      linha da tarefa.
--   2. tasks.color deixa de ser coluna legada e passa a ser a cor explícita
--      da atividade: nula significa "herda a cor do grupo".
--   3. duplicate_project passa a copiar responsável e cor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Responsável da tarefa
-- -----------------------------------------------------------------------------
alter table gantt.tasks add column if not exists responsible_name text;

alter table gantt.tasks drop constraint if exists tasks_responsible_name_check;
alter table gantt.tasks add constraint tasks_responsible_name_check
  check (responsible_name is null or char_length(btrim(responsible_name)) between 1 and 200);

-- -----------------------------------------------------------------------------
-- Cor da atividade
--
-- Antes, a coluna era legada (ignorado pela interface, a cor vinha do grupo).
-- Agora é a cor explícita da atividade; quando nula, a cor vem do grupo --
-- como já funcionava. Os valores antigos eram apenas cópias da cor do grupo,
-- por isso são descartados para que a alteração de cor do grupo volte a
-- ter efeito.
-- -----------------------------------------------------------------------------
update gantt.tasks set color = null where color is not null;

alter table gantt.tasks drop constraint if exists tasks_color_check;
alter table gantt.tasks add constraint tasks_color_check
  check (color is null or color ~* '^#[0-9a-f]{6}$');

-- -----------------------------------------------------------------------------
-- duplicate_project: copiar responsável e cor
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
      progress, color, position, is_milestone, group_id, responsible_name
    )
    select
      m.new_id, v_new_id, pm.new_id, t.name, t.description, t.start_date, t.end_date,
      t.progress, t.color, t.position, t.is_milestone, ig.id, t.responsible_name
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
