-- =============================================================================
-- Fase 7 (correção): exclusão de grupo realmente desvincula as atividades
--
-- clear_tasks_group_on_delete zerava apenas group_id; o gatilho
-- sync_task_group re-resolvia o grupo pelo nome herdado (group_name) e
-- devolvia o vínculo, fazendo a exclusão falhar por violação de chave
-- estrangeira. Agora o rótulo legado é zerado junto, de modo que a
-- desvinculação é respeitada.
-- =============================================================================

create or replace function gantt.clear_tasks_group_on_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update gantt.tasks
     set group_id = null,
         group_name = null
   where group_id = old.id;
  return old;
end;
$$;

notify pgrst, 'reload schema';
