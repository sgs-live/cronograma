-- Fase 4: duplicação de cronograma em operação atômica.
-- Qualquer usuário autenticado pode duplicar um cronograma que consiga visualizar;
-- a cópia pertence a quem duplicou e não herda editores do original.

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
      progress, color, position, is_milestone
    )
    select
      m.new_id, v_new_id, pm.new_id, t.name, t.description, t.start_date, t.end_date,
      t.progress, t.color, t.position, t.is_milestone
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
   where d.project_id = p_project_id;

  return v_new_id;
end;
$$;

revoke all on function gantt.duplicate_project(uuid) from public, anon, authenticated;
grant execute on function gantt.duplicate_project(uuid) to authenticated;

notify pgrst, 'reload schema';
