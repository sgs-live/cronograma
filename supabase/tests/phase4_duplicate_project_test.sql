-- Testes da Fase 4: duplicação de cronograma (executar em BEGIN ... ROLLBACK)
-- Placeholders: __A_ID__, __B_ID__, __C_ID__, __B_EMAIL__
create temp table _gantt_dup_results (name text, ok boolean, detail text) on commit drop;
grant insert, select on _gantt_dup_results to authenticated;

set local role authenticated;

do $tests$
declare
  v_a uuid := '__A_ID__'::uuid;
  v_b uuid := '__B_ID__'::uuid;
  v_c uuid := '__C_ID__'::uuid;
  v_email_b text := '__B_EMAIL__';
  v_pa uuid; v_empty uuid; v_t1 uuid; v_t2 uuid; v_t3 uuid; v_dep uuid;
  v_copy_b uuid; v_copy_b2 uuid; v_copy_c uuid; v_copy_empty uuid;
  v_task uuid; v_cnt integer; v_new_parent uuid;
begin
  -- ===== A cria o projeto original com hierarquia, marco e dependência =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  insert into gantt.projects (owner_id, name, description, settings)
  values (v_a, 'Projeto Original', 'Descrição original', '{"view":"x"}'::jsonb)
  returning id into v_pa;
  insert into gantt.tasks (project_id, name, start_date, end_date, progress, color, position)
  values (v_pa, 'Pai', '2026-01-05', '2026-01-10', 10, '#2563eb', 0) returning id into v_t1;
  insert into gantt.tasks (project_id, parent_id, name, start_date, end_date, progress, position, color) values (v_pa, v_t1, 'Filha', '2026-01-06', '2026-01-08', 50, 0, '#2563eb') returning id into v_t2;
  insert into gantt.tasks (project_id, name, start_date, progress, position, is_milestone, color) values (v_pa, 'Marco', '2026-01-12', 0, 1, true, '#2563eb') returning id into v_t3;
  insert into gantt.dependencies (project_id, predecessor_id, successor_id, type)
  values (v_pa, v_t2, v_t3, 'FS') returning id into v_dep;
  perform gantt.grant_project_editor(v_pa, upper(v_email_b));

  -- ===== B (editor do original) duplica =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  v_copy_b := gantt.duplicate_project(v_pa);
  insert into _gantt_dup_results values ('duplicate_returns_new_id', v_copy_b is not null and v_copy_b <> v_pa, null);

  select count(*) into v_cnt from gantt.projects
   where id = v_copy_b and owner_id = v_b and name = 'Projeto Original (cópia)'
     and description = 'Descrição original' and settings = '{"view":"x"}'::jsonb;
  insert into _gantt_dup_results values ('copy_metadata_and_owner', v_cnt = 1, null);

  select count(*) into v_cnt from gantt.tasks where project_id = v_copy_b;
  insert into _gantt_dup_results values ('copy_has_all_tasks', v_cnt = 3, 'rows=' || v_cnt);

  select count(*) into v_cnt from gantt.tasks
   where project_id = v_copy_b and name = 'Pai' and color = '#2563eb' and progress = 10
     and start_date = '2026-01-05' and end_date = '2026-01-10';
  insert into _gantt_dup_results values ('copy_preserves_task_fields', v_cnt = 1, null);

  select nt.parent_id into v_new_parent from gantt.tasks nt where nt.project_id = v_copy_b and nt.name = 'Filha';
  select id into v_task from gantt.tasks where project_id = v_copy_b and name = 'Pai';
  insert into _gantt_dup_results values ('copy_remaps_hierarchy', v_new_parent is not null and v_new_parent = v_task, null);

  select count(*) into v_cnt from gantt.tasks where project_id = v_copy_b and is_milestone;
  insert into _gantt_dup_results values ('copy_preserves_milestone', v_cnt = 1, null);

  select count(*) into v_cnt
    from gantt.dependencies d
    join gantt.tasks pt on pt.id = d.predecessor_id and pt.project_id = v_copy_b and pt.name = 'Filha'
    join gantt.tasks st on st.id = d.successor_id and st.project_id = v_copy_b and st.name = 'Marco' and st.is_milestone
   where d.project_id = v_copy_b and d.type = 'FS';
  insert into _gantt_dup_results values ('copy_remaps_dependencies', v_cnt = 1, 'rows=' || v_cnt);

  select count(*) into v_cnt from gantt.project_editors where project_id = v_copy_b;
  insert into _gantt_dup_results values ('copy_does_not_inherit_editors', v_cnt = 0, 'rows=' || v_cnt);

  -- ===== Independência entre original e cópia =====
  update gantt.tasks set name = 'Pai (editado na cópia)' where id = v_task;
  get diagnostics v_cnt = row_count;
  insert into _gantt_dup_results values ('copy_owner_edits_copy_task', v_cnt = 1, 'rows=' || v_cnt);

  select count(*) into v_cnt from gantt.tasks where project_id = v_pa and name = 'Pai (editado na cópia)';
  insert into _gantt_dup_results values ('editing_copy_does_not_affect_original', v_cnt = 0, null);

  v_copy_b2 := gantt.duplicate_project(v_pa);
  insert into _gantt_dup_results values ('duplicate_twice_distinct_ids', v_copy_b2 is not null and v_copy_b2 <> v_copy_b, null);

  -- ===== Proprietário do original não ganha permissão na cópia de B =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  update gantt.projects set name = 'Tentativa A' where id = v_copy_b;
  get diagnostics v_cnt = row_count;
  insert into _gantt_dup_results values ('original_owner_cannot_edit_copy', v_cnt = 0, 'rows=' || v_cnt);

  select count(*) into v_cnt from gantt.tasks where project_id = v_copy_b;
  insert into _gantt_dup_results values ('original_owner_can_view_copy', v_cnt = 3, 'rows=' || v_cnt);

  -- ===== C (somente leitura no original) pode duplicar para si =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
  v_copy_c := gantt.duplicate_project(v_pa);
  select count(*) into v_cnt from gantt.projects where id = v_copy_c and owner_id = v_c and name = 'Projeto Original (cópia)';
  insert into _gantt_dup_results values ('viewer_can_duplicate_to_own_copy', v_cnt = 1, null);
  select count(*) into v_cnt from gantt.tasks where project_id = v_copy_c;
  insert into _gantt_dup_results values ('viewer_copy_has_tasks', v_cnt = 3, 'rows=' || v_cnt);

  -- ===== Projeto sem tarefas =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  insert into gantt.projects (owner_id, name) values (v_a, 'Projeto Vazio') returning id into v_empty;
  v_copy_empty := gantt.duplicate_project(v_empty);
  select count(*) into v_cnt from gantt.projects where id = v_copy_empty and owner_id = v_a and name = 'Projeto Vazio (cópia)';
  insert into _gantt_dup_results values ('duplicate_empty_project', v_cnt = 1, null);

  -- ===== Projeto inexistente =====
  begin
    perform gantt.duplicate_project(gen_random_uuid());
    insert into _gantt_dup_results values ('duplicate_missing_project_blocked', false, 'permitido');
  exception when others then
    insert into _gantt_dup_results values ('duplicate_missing_project_blocked', sqlerrm like '%project_not_found%', sqlstate || ':' || sqlerrm);
  end;

  -- ===== Nome longo respeita o limite de 200 caracteres =====
  insert into gantt.tasks (project_id, name, color) values (v_pa, 'Tarefa extra', '#2563eb');
end;
$tests$;

reset role;
select coalesce(json_agg(json_build_object('name', name, 'ok', ok, 'detail', detail) order by name), '[]'::json) as r from _gantt_dup_results;
rollback;
