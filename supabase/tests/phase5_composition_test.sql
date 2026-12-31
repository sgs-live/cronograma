-- Testes da Fase 5: criação e edição de composições (executar em BEGIN ... ROLLBACK)
-- Placeholders: __A_ID__, __B_ID__, __C_ID__, __B_EMAIL__
create temp table _gantt_comp_results (name text, ok boolean, detail text) on commit drop;
grant insert, select on _gantt_comp_results to authenticated;

set local role authenticated;

do $tests$
declare
  v_a uuid := '__A_ID__'::uuid;
  v_b uuid := '__B_ID__'::uuid;
  v_c uuid := '__C_ID__'::uuid;
  v_email_b text := '__B_EMAIL__';
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_comp uuid; v_comp2 uuid; v_comp3 uuid;
  v_link1 record; v_link2 record; v_cnt integer; v_colors text[];
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  insert into gantt.projects (owner_id, name) values (v_a, 'Comp P1') returning id into v_p1;
  insert into gantt.projects (owner_id, name) values (v_a, 'Comp P2') returning id into v_p2;
  insert into gantt.projects (owner_id, name) values (v_a, 'Comp P3') returning id into v_p3;

  -- ===== Criação =====
  v_comp := gantt.create_composition('  Composição Teste  ', '  Descrição  ', array[v_p2, v_p1]);
  insert into _gantt_comp_results values ('create_returns_id', v_comp is not null, null);

  select count(*) into v_cnt from gantt.compositions where id = v_comp and owner_id = v_a and name = 'Composição Teste' and description = 'Descrição';
  insert into _gantt_comp_results values ('create_trims_and_sets_owner', v_cnt = 1, null);

  select * into v_link1 from gantt.composition_projects where composition_id = v_comp and display_order = 0;
  select * into v_link2 from gantt.composition_projects where composition_id = v_comp and display_order = 1;
  insert into _gantt_comp_results values ('create_preserves_order', v_link1.project_id = v_p2 and v_link2.project_id = v_p1, null);
  insert into _gantt_comp_results values ('create_applies_palette_colors', v_link1.color = '#2563eb' and v_link2.color = '#16a34a' and v_link1.visible and v_link2.visible, null);

  -- Duplicados são removidos preservando a primeira ordem
  v_comp2 := gantt.create_composition('Comp Duplicados', '', array[v_p3, v_p2, v_p3]);
  select count(*) into v_cnt from gantt.composition_projects where composition_id = v_comp2;
  insert into _gantt_comp_results values ('create_dedupes_projects', v_cnt = 2, 'rows=' || v_cnt);
  insert into _gantt_comp_results values ('create_dedupe_keeps_first_order', (select project_id from gantt.composition_projects where composition_id = v_comp2 and display_order = 0) = v_p3 and (select project_id from gantt.composition_projects where composition_id = v_comp2 and display_order = 1) = v_p2, null);

  -- ===== Validações =====
  begin
    perform gantt.create_composition('Só um', '', array[v_p1]);
    insert into _gantt_comp_results values ('create_requires_two_projects', false, 'permitido');
  exception when others then
    insert into _gantt_comp_results values ('create_requires_two_projects', sqlerrm like '%composition_requires_two_projects%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.create_composition('Repetido', '', array[v_p1, v_p1]);
    insert into _gantt_comp_results values ('create_requires_two_distinct', false, 'permitido');
  exception when others then
    insert into _gantt_comp_results values ('create_requires_two_distinct', sqlerrm like '%composition_requires_two_projects%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.create_composition('Inexistente', '', array[v_p1, gen_random_uuid()]);
    insert into _gantt_comp_results values ('create_unknown_project_blocked', false, 'permitido');
  exception when others then
    insert into _gantt_comp_results values ('create_unknown_project_blocked', sqlerrm like '%project_not_found%', sqlstate || ':' || sqlerrm);
  end;

  begin
    perform gantt.create_composition('   ', '', array[v_p1, v_p2]);
    insert into _gantt_comp_results values ('create_empty_name_blocked', false, 'permitido');
  exception when others then
    insert into _gantt_comp_results values ('create_empty_name_blocked', sqlerrm like '%invalid_name%', sqlstate || ':' || sqlerrm);
  end;

  -- ===== Permissões: B (sem autorização) apenas visualiza =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from gantt.compositions where id = v_comp;
  insert into _gantt_comp_results values ('other_user_can_view_composition', v_cnt = 1, null);

  update gantt.compositions set name = 'Hackeado' where id = v_comp;
  get diagnostics v_cnt = row_count;
  insert into _gantt_comp_results values ('other_user_cannot_update_composition', v_cnt = 0, 'rows=' || v_cnt);

  update gantt.composition_projects set visible = false where composition_id = v_comp;
  get diagnostics v_cnt = row_count;
  insert into _gantt_comp_results values ('other_user_cannot_update_composition_projects', v_cnt = 0, 'rows=' || v_cnt);

  begin
    insert into gantt.composition_projects (composition_id, project_id) values (v_comp, v_p3);
    insert into _gantt_comp_results values ('other_user_cannot_add_project_to_composition', false, 'permitido');
  exception when others then
    insert into _gantt_comp_results values ('other_user_cannot_add_project_to_composition', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  -- ===== Compartilhamento de composição =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  perform gantt.grant_composition_editor(v_comp, upper(v_email_b));
  select count(*) into v_cnt from gantt.list_composition_editors(v_comp);
  insert into _gantt_comp_results values ('owner_lists_composition_editors', v_cnt = 1, 'rows=' || v_cnt);

  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  update gantt.compositions set name = 'Comp editada por B' where id = v_comp;
  get diagnostics v_cnt = row_count;
  insert into _gantt_comp_results values ('composition_editor_updates_metadata', v_cnt = 1, 'rows=' || v_cnt);

  update gantt.composition_projects set visible = false, color = '#000000' where composition_id = v_comp and project_id = v_p2;
  get diagnostics v_cnt = row_count;
  insert into _gantt_comp_results values ('composition_editor_updates_links', v_cnt = 1, 'rows=' || v_cnt);

  insert into gantt.composition_projects (composition_id, project_id, display_order, color, visible) values (v_comp, v_p3, 2, '#7c3aed', true);
  insert into _gantt_comp_results values ('composition_editor_adds_project', true, null);

  begin
    insert into gantt.tasks (project_id, name, color) values (v_p1, 'Invasora', '#2563eb');
    insert into _gantt_comp_results values ('composition_editor_cannot_edit_source_project', false, 'permitido');
  exception when others then
    insert into _gantt_comp_results values ('composition_editor_cannot_edit_source_project', sqlstate = '42501', sqlstate || ':' || sqlerrm);
  end;

  -- Revogação
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  perform gantt.revoke_composition_editor(v_comp, v_b);
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  update gantt.composition_projects set visible = true where composition_id = v_comp;
  get diagnostics v_cnt = row_count;
  insert into _gantt_comp_results values ('revoked_editor_cannot_update_links', v_cnt = 0, 'rows=' || v_cnt);

  -- ===== Exclusão: somente proprietário =====
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  with x as (delete from gantt.compositions where id = v_comp returning 1) select count(*) into v_cnt from x;
  insert into _gantt_comp_results values ('non_owner_cannot_delete_composition', v_cnt = 0, 'rows=' || v_cnt);

  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  delete from gantt.compositions where id = v_comp;
  select count(*) into v_cnt from gantt.composition_projects where composition_id = v_comp;
  insert into _gantt_comp_results values ('delete_composition_cascades_links', v_cnt = 0, 'rows=' || v_cnt);

  delete from gantt.compositions where id = v_comp2;
  select count(*) into v_cnt from gantt.compositions where id in (v_comp, v_comp2);
  insert into _gantt_comp_results values ('owner_deletes_compositions', v_cnt = 0, null);
end;
$tests$;

reset role;
select coalesce(json_agg(json_build_object('name', name, 'ok', ok, 'detail', detail) order by name), '[]'::json) as r from _gantt_comp_results;
rollback;
