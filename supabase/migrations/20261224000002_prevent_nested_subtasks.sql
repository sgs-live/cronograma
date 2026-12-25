-- -----------------------------------------------------------------------------
-- Impede hierarquia com mais de dois niveis.
--
-- Só uma atividade de raiz (sem pai) pode receber subtarefas. Sem essa trava,
-- a interface poderia criar um terceiro nivel, que o quadro e o editor nao
-- sabem tratar (datas travadas e periodos divergentes entre as telas).
-- -----------------------------------------------------------------------------
create or replace function gantt.prevent_nested_subtasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_parent uuid;
begin
  if new.parent_id is null then
    return new;
  end if;

  select t.parent_id
    into v_parent_parent
    from gantt.tasks t
    where t.id = new.parent_id
      and t.project_id = new.project_id;

  if v_parent_parent is not null then
    raise exception 'task_nested_subtask' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger tasks_prevent_nested_subtasks
before insert or update of parent_id, project_id on gantt.tasks
for each row execute function gantt.prevent_nested_subtasks();

notify pgrest, 'reload schema';
