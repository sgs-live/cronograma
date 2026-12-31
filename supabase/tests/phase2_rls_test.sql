-- Testes de RLS e RPCs da Fase 2 (executar dentro de BEGIN ... ROLLBACK)
-- Placeholders substituídos pelo script de validação: __A_ID__, __B_ID__, __C_ID__, __A_EMAIL__, __B_EMAIL__, __C_EMAIL__
create temp table _gantt_test_results (name text, ok boolean, detail text) on commit drop;
grant insert, select on _gantt_test_results to authenticated;

set local role authenticated;

do $tests$
declare
  v_a uuid := '__A_ID__'::uuid;
  v_b uuid := '__B_ID__'::uuid;
  v_c uuid := '__C_ID__'::uuid;
  v_email_a text := '__A_EMAIL__';
  v_email_b text := '__B_EMAIL__';
  v_email_c text := '__C_EMAIL__';
  v_pa uuid; v_pb uuid; v_t1 uuid; v_t2 uuid; v_t3 uuid; v_t4 uuid; v_tb uuid;
  v_task uuid; v_task2 uuid; v_comp uuid; v_cp uuid; v_dep uuid;
  v_cnt integer; v_bool boolean; v_json jsonb; v_err text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  select auth.uid() = v_a into v_bool;
  insert into _gantt_test_results values ('auth_uid_reads_claims', coalesce(v_bool, false), null);

  -- ========== OWNER (A) — operações permitidas ==========
  insert into gantt.projects (owner_id, name, description) values (v_a, 'Projeto Teste A', 'Projeto criado em teste') returning id into v_pa;
  insert into _gantt_test_results values ('owner_creates_project', v_pa is not null, null);

  insert into gantt.tasks (project_id, name, start_date, end_date, position, color) values (v_pa, 'Tarefa 1', '2026-01-05', '2026-01-10', 0, '#2563eb') returning id into v_t1;
  insert into gantt.tasks (project_id, parent_id, name, start_date, end_date, position, color) values (v_pa, v_t1, 'Subtarefa 1.1', '2026-01-05', '2026-01-07', 0, '#2563eb') returning id into v_t2;
  insert into gantt.tasks (project_id, name, start_date, progress, position, is_milestone, color) values (v_pa, 'Marco 1', '2026-01-12', 0, 1, true, '#2563eb') returning id into v_t3;
  insert into gantt.tasks (project_id, name, start_date, end_date, progress, position, color) values (v_pa, 'Tarefa 2', '2026-01-13', '2026-01-20', 50, 2, '#2563eb') returning id into v_t4;
  insert into _gantt_test_results values ('owner_creates_hierarchy_and_milestone', v_t1 is not null and v_t2 is not null and v_t3 is not null and v_t4 is not null, null);

  insert into gantt.dependencies (project_id, predecessor_id, successor_id, type) values (v_pa, v_t2, v_t3, 'FS') returning id into v_dep;
  insert into _gantt_test_results values ('owner_creates_dependency_fs', v_dep is not null, null);

  -- Segundo projeto do A (para testes de integridade entre projetos e composição)
  insert into gantt.projects (owner_id, name) values (v_a, 'Projeto Teste B') returning id into v_pb;
  insert into gantt.tasks (project_id, name, start_date, end_date, color) values (v_pb, 'Tarefa do projeto B', '2026-02-01', '2026-02-05', '#2563eb') returning id into v_tb;

  -- ========== INTEGRIDADE: datas, marcos, hierarquia, dependências ==========
  begin
    insert into gantt.tasks (project_id, name, start_date, end_date, color) values (v_pa, 'Datas invertidas', '2026-03-10', '2026-03-01', '#2563eb');
    insert into _gantt_test_results values ('dates_end_before_start_blocked', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('dates_end_before_start_blocked', sqlstate = '23514', sqlstate || ':' || sqlerrm);
  end;

  begin
    insert into gantt.tasks (project_id, name, start_date, end_date, is_milestone, color) values (v_pa, 'Marco inválido', '2026-03-01', '2026-03-05', true, '#2563eb');
    insert into _gantt_test_results values ('milestone_end_must_equal_start', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('milestone_end_must_equal_start', sqlstate = '23514', sqlstate || ':' || sqlerrm);
  end;

  begin
    update gantt.tasks set parent_id = v_t2 where id = v_t1;
    insert into _gantt_test_results values ('task_parent_cycle_blocked', false, 'update permitido');
  exception when others then
    -- A hierarquia tem dois niveis: o gatilho de subtarefa aninhada (Fase 9) recusa
    -- antes do de ciclo, entao o erro pode ser 'task_nested_subtask' ou 'task_parent_cycle'.
    insert into _gantt_test_results values ('task_parent_cycle_blocked', sqlerrm like '%task_parent_cycle%' or sqlerrm like '%task_nested_subtask%', sqlstate || ':' || sqlerrm);
  end;

  begin
    update gantt.tasks set parent_id = v_t1 where id = v_t1;
    insert into _gantt_test_results values ('task_parent_self_blocked', false, 'update permitido');
  exception when others then
    insert into _gantt_test_results values ('task_parent_self_blocked', sqlstate = '23514', sqlstate || ':' || sqlerrm);
  end;

  begin
    insert into gantt.dependencies (project_id, predecessor_id, successor_id, type) values (v_pa, v_t3, v_t2, 'FS');
    insert into _gantt_test_results values ('dependency_cycle_direct_blocked', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('dependency_cycle_direct_blocked', sqlerrm like '%dependency_cycle%', sqlstate || ':' || sqlerrm);
  end;

  insert into gantt.dependencies (project_id, predecessor_id, successor_id, type) values (v_pa, v_t3, v_t4, 'FS');
  begin
    insert into gantt.dependencies (project_id, predecessor_id, successor_id, type) values (v_pa, v_t4, v_t2, 'FS');
    insert into _gantt_test_results values ('dependency_cycle_indirect_blocked', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('dependency_cycle_indirect_blocked', sqlerrm like '%dependency_cycle%', sqlstate || ':' || sqlerrm);
  end;

  begin
    insert into gantt.dependencies (project_id, predecessor_id, successor_id, type) values (v_pa, v_t1, v_t1, 'FS');
    insert into _gantt_test_results values ('dependency_self_blocked', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('dependency_self_blocked', sqlstate = '23514', sqlstate || ':' || sqlerrm);
  end;

  begin
    insert into gantt.dependencies (project_id, predecessor_id, successor_id, type) values (v_pa, v_t1, v_tb, 'FS');
    insert into _gantt_test_results values ('dependency_cross_project_blocked', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('dependency_cross_project_blocked', sqlstate = '23503', sqlstate || ':' || sqlerrm);
  end;

  begin
    update gantt.projects set owner_id = v_b where id = v_pa;
    insert into _gantt_test_results values ('owner_immutable_on_project', false, 'update permitido');
  exception when others then
    insert into _gantt_test_results values ('owner_immutable_on_project', sqlerrm like '%owner_immutable%', sqlstate || ':' || sqlerrm);
  end;

  -- ========== AUTORIZAÇÃO POR E-MAIL (RPCs) ==========
  v_json := gantt.grant_project_editor(v_pa, upper(v_email_b));
  insert into _gantt_test_results values (
    'grant_editor_email_normalized',
    (v_json ->> 'user_id')::uuid = v_b and (v_json ->> 'authorized_email') = lower(v_email_b),
    null
  );

  select count(*), min(authorized_email) into v_cnt, v_err from gantt.list_project_editors(v_pa);
  insert into _gantt_test_results values (
    'owner_lists_editors',
    v_cnt = 1 and v_err = lower(v_email_b),
    'rows=' || v_cnt
  );

  begin
    perform gantt.grant_project_editor(v_pa, upper(v_email_b));
    insert into _gantt_test_results values ('grant_duplicate_blocked', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('grant_duplicate_blocked', sqlerrm like '%already_editor%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.grant_project_editor(v_pa, upper(v_email_a));
    insert into _gantt_test_results values ('grant_self_blocked', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('grant_self_blocked', sqlerrm like '%cannot_grant_self%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.grant_project_editor(v_pa, 'nao-cadastrado-' || replace(gen_random_uuid()::text, '-', '') || '@example.invalid');
    insert into _gantt_test_results values ('grant_unknown_email_blocked', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('grant_unknown_email_blocked', sqlerrm like '%email_not_registered%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.grant_project_editor(v_pa, 'email-invalido');
    insert into _gantt_test_results values ('grant_invalid_email_blocked', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('grant_invalid_email_blocked', sqlerrm like '%invalid_email%', sqlstate || ':' || sqlerrm);
  end;

  begin
    insert into gantt.project_editors (project_id, user_id, authorized_email, granted_by)
    values (v_pa, v_c, lower(v_email_c), v_a);
    insert into _gantt_test_results values ('direct_write_on_editors_blocked', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('direct_write_on_editors_blocked', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  select count(*) into v_cnt from gantt.project_editors where project_id = v_pa;
  insert into _gantt_test_results values ('owner_reads_editors_table', v_cnt = 1, 'rows=' || v_cnt);

  -- ========== EDITOR (B) — pode editar, não pode administrar ==========
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);

  insert into gantt.tasks (project_id, name, start_date, end_date, color) values (v_pa, 'Tarefa do editor', '2026-01-15', '2026-01-16', '#2563eb') returning id into v_task;
  update gantt.tasks set progress = 25, name = 'Tarefa do editor (editada)' where id = v_task returning id into v_task2;
  insert into _gantt_test_results values ('editor_can_insert_and_update_task', v_task is not null and v_task2 = v_task, null);

  update gantt.projects set name = 'Projeto Teste A (editor)' where id = v_pa;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('editor_can_update_project_metadata', v_cnt = 1, 'rows=' || v_cnt);

  update gantt.tasks set progress = 30 where id = v_t1;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('editor_can_update_other_task', v_cnt = 1, 'rows=' || v_cnt);

  with x as (delete from gantt.projects where id = v_pa returning 1) select count(*) into v_cnt from x;
  insert into _gantt_test_results values ('editor_cannot_delete_project', v_cnt = 0, 'rows=' || v_cnt);

  begin
    update gantt.projects set owner_id = v_b where id = v_pa;
    insert into _gantt_test_results values ('editor_cannot_change_project_owner', false, 'update permitido');
  exception when others then
    insert into _gantt_test_results values ('editor_cannot_change_project_owner', sqlerrm like '%owner_immutable%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.grant_project_editor(v_pa, upper(v_email_c));
    insert into _gantt_test_results values ('editor_cannot_grant_editor', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('editor_cannot_grant_editor', sqlerrm like '%not_project_owner%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform 1 from gantt.list_project_editors(v_pa);
    insert into _gantt_test_results values ('editor_cannot_list_editors', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('editor_cannot_list_editors', sqlerrm like '%not_project_owner%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.revoke_project_editor(v_pa, v_b);
    insert into _gantt_test_results values ('editor_cannot_revoke_editor', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('editor_cannot_revoke_editor', sqlerrm like '%not_project_owner%', sqlstate || ':' || sqlerrm);
  end;

  select count(*) into v_cnt from gantt.project_editors where project_id = v_pa;
  insert into _gantt_test_results values ('editor_reads_only_own_grants', v_cnt = 1, 'rows=' || v_cnt);

  -- ========== OUTRO USUÁRIO (C) — somente leitura ==========
  perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from gantt.projects where id = v_pa;
  insert into _gantt_test_results values ('other_user_can_view_project', v_cnt = 1, null);

  select count(*) into v_cnt from gantt.tasks where project_id = v_pa;
  insert into _gantt_test_results values ('other_user_can_view_tasks', v_cnt >= 4, 'rows=' || v_cnt);

  begin
    insert into gantt.tasks (project_id, name, color) values (v_pa, 'Tarefa invasora', '#2563eb');
    insert into _gantt_test_results values ('other_user_cannot_insert_task', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('other_user_cannot_insert_task', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  update gantt.tasks set progress = 90 where project_id = v_pa;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('other_user_cannot_update_tasks', v_cnt = 0, 'rows=' || v_cnt);

  with x as (delete from gantt.tasks where project_id = v_pa returning 1) select count(*) into v_cnt from x;
  insert into _gantt_test_results values ('other_user_cannot_delete_tasks', v_cnt = 0, 'rows=' || v_cnt);

  update gantt.projects set name = 'Hackeado' where id = v_pa;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('other_user_cannot_update_project', v_cnt = 0, 'rows=' || v_cnt);

  select count(*) into v_cnt from gantt.project_editors where project_id = v_pa;
  insert into _gantt_test_results values ('non_editor_cannot_read_editors_table', v_cnt = 0, 'rows=' || v_cnt);

  begin
    insert into gantt.projects (owner_id, name) values (v_a, 'Projeto forjado');
    insert into _gantt_test_results values ('cannot_create_project_for_other_owner', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('cannot_create_project_for_other_owner', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  update gantt.profiles set display_name = 'Nome Teste C' where id = v_c;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('profile_update_own_allowed', v_cnt = 1, 'rows=' || v_cnt);

  update gantt.profiles set display_name = 'Hackeado' where id = v_a;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('profile_update_others_blocked', v_cnt = 0, 'rows=' || v_cnt);

  -- ========== REVOGAÇÃO E NOVA CONCESSÃO ==========
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);

  select gantt.revoke_project_editor(v_pa, v_b) into v_bool;
  insert into _gantt_test_results values ('owner_revokes_editor', v_bool = true, null);

  select gantt.revoke_project_editor(v_pa, v_b) into v_bool;
  insert into _gantt_test_results values ('revoke_when_not_active_returns_false', v_bool = false, null);

  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);

  begin
    insert into gantt.tasks (project_id, name, color) values (v_pa, 'Tarefa após revogação', '#2563eb');
    insert into _gantt_test_results values ('revoked_editor_cannot_insert_task', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('revoked_editor_cannot_insert_task', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  update gantt.tasks set progress = 99 where id = v_task;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('revoked_editor_cannot_update_task', v_cnt = 0, 'rows=' || v_cnt);

  select count(*) into v_cnt from gantt.projects where id = v_pa;
  insert into _gantt_test_results values ('revoked_editor_still_views_project', v_cnt = 1, null);

  -- Reconceder após revogação
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  v_json := gantt.grant_project_editor(v_pa, v_email_b);
  insert into _gantt_test_results values ('regrant_after_revoke_allowed', (v_json ->> 'user_id')::uuid = v_b, null);
  select count(*) into v_cnt from gantt.project_editors where project_id = v_pa;
  insert into _gantt_test_results values ('editors_include_revoked_history_row', v_cnt = 2, 'rows=' || v_cnt);

  -- ========== COMPOSIÇÕES ==========
  insert into gantt.compositions (owner_id, name) values (v_a, 'Composição Teste') returning id into v_comp;
  insert into _gantt_test_results values ('owner_creates_composition', v_comp is not null, null);

  insert into gantt.composition_projects (composition_id, project_id, display_order, color) values (v_comp, v_pa, 0, '#2563eb') returning id into v_cp;
  insert into _gantt_test_results values ('owner_adds_project_to_composition', v_cp is not null, null);

  -- C (sem permissão) pode ver a composição, mas não alterá-la
  perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from gantt.compositions where id = v_comp;
  insert into _gantt_test_results values ('other_user_can_view_composition', v_cnt = 1, null);

  update gantt.compositions set name = 'Alterada por C' where id = v_comp;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('other_user_cannot_update_composition', v_cnt = 0, 'rows=' || v_cnt);

  begin
    insert into gantt.composition_projects (composition_id, project_id) values (v_comp, v_pb);
    insert into _gantt_test_results values ('other_user_cannot_add_composition_project', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('other_user_cannot_add_composition_project', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  -- A concede edição da composição a B
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  v_json := gantt.grant_composition_editor(v_comp, upper(v_email_b));
  insert into _gantt_test_results values ('composition_grant_editor', (v_json ->> 'user_id')::uuid = v_b, null);

  -- B (editor da composição) pode editar metadados e projetos da composição,
  -- mas NÃO ganha permissão de edição nos cronogramas de origem.
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  update gantt.compositions set name = 'Composição (editada por B)' where id = v_comp;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('composition_editor_can_update_composition', v_cnt = 1, 'rows=' || v_cnt);

  insert into gantt.composition_projects (composition_id, project_id, display_order, color, visible) values (v_comp, v_pb, 1, '#16a34a', true) returning id into v_cp;
  insert into _gantt_test_results values ('composition_editor_can_add_project', v_cp is not null, null);

  begin
    insert into gantt.tasks (project_id, name, color) values (v_pb, 'Tarefa invasora via composição', '#2563eb');
    insert into _gantt_test_results values ('composition_editor_cannot_edit_source_project', false, 'inserção permitida');
  exception when others then
    insert into _gantt_test_results values ('composition_editor_cannot_edit_source_project', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.grant_composition_editor(v_comp, v_email_c);
    insert into _gantt_test_results values ('composition_editor_cannot_grant', false, 'permitido');
  exception when others then
    insert into _gantt_test_results values ('composition_editor_cannot_grant', sqlerrm like '%not_composition_owner%', sqlstate || ':' || sqlerrm);
  end;

  -- A revoga B da composição
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  select gantt.revoke_composition_editor(v_comp, v_b) into v_bool;
  insert into _gantt_test_results values ('composition_owner_revokes', v_bool = true, null);

  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  update gantt.compositions set name = 'Depois da revogação' where id = v_comp;
  get diagnostics v_cnt = row_count;
  insert into _gantt_test_results values ('revoked_composition_editor_cannot_update', v_cnt = 0, 'rows=' || v_cnt);

  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  begin
    update gantt.compositions set owner_id = v_b where id = v_comp;
    insert into _gantt_test_results values ('composition_owner_immutable', false, 'update permitido');
  exception when others then
    insert into _gantt_test_results values ('composition_owner_immutable', sqlerrm like '%owner_immutable%', sqlstate || ':' || sqlerrm);
  end;

  -- ========== EXCLUSÃO: somente proprietário; cascata consistente ==========
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  delete from gantt.projects where id = v_pa;
  select count(*) into v_cnt from gantt.tasks where project_id = v_pa;
  insert into _gantt_test_results values ('delete_project_cascades_tasks', v_cnt = 0, 'tasks=' || v_cnt);

  select count(*) into v_cnt from gantt.dependencies where project_id = v_pa;
  insert into _gantt_test_results values ('delete_project_cascades_dependencies', v_cnt = 0, 'deps=' || v_cnt);

  select count(*) into v_cnt from gantt.composition_projects where project_id = v_pa;
  insert into _gantt_test_results values ('delete_project_cascades_composition_links', v_cnt = 0, 'links=' || v_cnt);

  delete from gantt.compositions where id = v_comp;
  select count(*) into v_cnt from gantt.compositions where id = v_comp;
  insert into _gantt_test_results values ('owner_deletes_composition', v_cnt = 0, null);
end;
$tests$;

reset role;
select coalesce(json_agg(json_build_object('name', name, 'ok', ok, 'detail', detail) order by name), '[]'::json) as r from _gantt_test_results;
rollback;
