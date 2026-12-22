-- Fase 5: criação atômica de composição (nome, descrição e 2+ cronogramas).
create or replace function gantt.create_composition(p_name text, p_description text, p_project_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := coalesce(btrim(p_description), '');
  v_ids uuid[];
  v_existing_count integer;
  v_id uuid := gen_random_uuid();
  v_palette text[] := array['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#475569'];
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if v_name = '' or char_length(v_name) > 200 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  -- Remove duplicados preservando a ordem de seleção.
  select coalesce(array_agg(s.x order by s.first_pos), '{}'::uuid[])
    into v_ids
    from (
      select t.x, min(t.ord) as first_pos
        from unnest(coalesce(p_project_ids, '{}'::uuid[])) with ordinality as t(x, ord)
       where t.x is not null
       group by t.x
    ) s;

  if coalesce(array_length(v_ids, 1), 0) < 2 then
    raise exception 'composition_requires_two_projects' using errcode = '22023';
  end if;

  select count(*) into v_existing_count from gantt.projects p where p.id = any(v_ids);
  if v_existing_count <> array_length(v_ids, 1) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;

  insert into gantt.compositions (id, owner_id, name, description)
  values (v_id, v_uid, v_name, v_description);

  insert into gantt.composition_projects (composition_id, project_id, display_order, color, visible)
  select
    v_id,
    t.pid,
    (t.ord - 1)::integer,
    v_palette[((t.ord - 1) % array_length(v_palette, 1)) + 1],
    true
  from unnest(v_ids) with ordinality as t(pid, ord);

  return v_id;
end;
$$;

revoke all on function gantt.create_composition(text, text, uuid[]) from public, anon, authenticated;
grant execute on function gantt.create_composition(text, text, uuid[]) to authenticated;

notify pgrst, 'reload schema';
