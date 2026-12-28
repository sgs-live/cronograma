-- =============================================================================
-- Setor da atividade e etiquetas de nome (setor e responsável)
--
-- O campo "Setor" entra como coluna propria, com o mesmo formato do
-- responsavel: as etiquetas ficam no mesmo texto, separadas por ponto e
-- virgula ("Engenharia; Obras").
--
-- O limite do responsavel sobe de 200 para 500 caracteres, porque os dois
-- campos agora podem ter varias etiquetas. O banco continua recusando
-- texto vazio (NULL ou de 1 a 500 caracteres).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Setor da atividade
-- -----------------------------------------------------------------------------
alter table gantt.tasks add column if not exists sector_name text;

alter table gantt.tasks drop constraint if exists tasks_sector_name_check;
alter table gantt.tasks add constraint tasks_sector_name_check
  check (sector_name is null or char_length(btrim(sector_name)) between 1 and 500);

-- -----------------------------------------------------------------------------
-- Responsavel: o limite acompanha o das etiquetas
-- -----------------------------------------------------------------------------
alter table gantt.tasks drop constraint if exists tasks_responsible_name_check;
alter table gantt.tasks add constraint tasks_responsible_name_check
  check (responsible_name is null or char_length(btrim(responsible_name)) between 1 and 500);

-- -----------------------------------------------------------------------------
-- duplicate_project: copiar tambem o setor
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
      progress, color, position, is_milestone, responsible_name, sector_name
    )
    select
      m.new_id, v_new_id, pm.new_id, t.name, t.description, t.start_date, t.end_date,
      t.progress, t.color, t.position, t.is_milestone, t.responsible_name, t.sector_name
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

notify pgrest, 'reload schema';
