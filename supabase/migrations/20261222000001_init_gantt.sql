-- =============================================================================
-- Plataforma de Cronogramas Gantt — Fase 2
-- Schema dedicado "gantt" no projeto Supabase compartilhado (rdkvvigjmowtvhxqlrnp)
--
-- Regras implementadas:
--  * Todos os usuários autenticados visualizam todos os cronogramas e composições.
--  * Edição de cronograma: proprietário ou editores ativos em project_editors.
--  * Edição de composição: proprietário ou editores ativos em composition_editors.
--  * Exclusão e gerenciamento de editores: somente o proprietário.
--  * Autorizações por e-mail são criadas apenas via RPC (SECURITY DEFINER).
-- =============================================================================

create schema if not exists gantt;
revoke all on schema gantt from public;
grant usage on schema gantt to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Funções utilitárias de gatilho
-- -----------------------------------------------------------------------------
create or replace function gantt.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function gantt.prevent_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'owner_immutable' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles (1:1 com auth.users)
-- -----------------------------------------------------------------------------
create table gantt.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 200),
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on gantt.profiles
for each row execute function gantt.set_updated_at();

-- -----------------------------------------------------------------------------
-- projects (cronogramas)
-- -----------------------------------------------------------------------------
create table gantt.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references gantt.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  description text not null default '',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_owner_id_idx on gantt.projects (owner_id);

create trigger projects_set_updated_at
before update on gantt.projects
for each row execute function gantt.set_updated_at();

create trigger projects_prevent_owner_change
before update of owner_id on gantt.projects
for each row execute function gantt.prevent_owner_change();

-- -----------------------------------------------------------------------------
-- tasks (atividades, subtarefas e marcos)
-- -----------------------------------------------------------------------------
create table gantt.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references gantt.projects(id) on delete cascade,
  parent_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 300),
  description text not null default '',
  start_date date,
  end_date date,
  progress smallint not null default 0 check (progress between 0 and 100),
  color text,
  position integer not null default 0,
  is_milestone boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_project_id_id_key unique (project_id, id),
  constraint tasks_parent_same_project_fk
    foreign key (project_id, parent_id)
    references gantt.tasks (project_id, id)
    on delete cascade,
  constraint tasks_parent_not_self_check check (parent_id is null or parent_id <> id),
  constraint tasks_dates_check check (start_date is null or end_date is null or end_date >= start_date),
  constraint tasks_milestone_check check (
    not is_milestone
    or (start_date is not null and (end_date is null or end_date = start_date))
  )
);

create index tasks_project_parent_position_idx on gantt.tasks (project_id, parent_id, position);
create index tasks_parent_id_idx on gantt.tasks (parent_id);

create trigger tasks_set_updated_at
before update on gantt.tasks
for each row execute function gantt.set_updated_at();

create or replace function gantt.prevent_parent_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current uuid;
  v_depth integer := 0;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'task_parent_cycle' using errcode = '23514';
  end if;

  v_current := new.parent_id;
  while v_current is not null loop
    if v_current = new.id then
      raise exception 'task_parent_cycle' using errcode = '23514';
    end if;

    select t.parent_id
      into v_current
      from gantt.tasks t
     where t.id = v_current
       and t.project_id = new.project_id;

    if not found then
      return new;
    end if;

    v_depth := v_depth + 1;
    if v_depth > 1000 then
      raise exception 'task_hierarchy_too_deep' using errcode = '54001';
    end if;
  end loop;

  return new;
end;
$$;

create trigger tasks_prevent_parent_cycle
before insert or update of parent_id, project_id on gantt.tasks
for each row execute function gantt.prevent_parent_cycle();

-- -----------------------------------------------------------------------------
-- dependencies (relações entre tarefas do mesmo cronograma)
-- -----------------------------------------------------------------------------
create table gantt.dependencies (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references gantt.projects(id) on delete cascade,
  predecessor_id uuid not null,
  successor_id uuid not null,
  type text not null default 'FS' check (type in ('FS', 'SS', 'FF', 'SF')),
  lag integer not null default 0,
  created_at timestamptz not null default now(),
  constraint dependencies_unique_pair unique (predecessor_id, successor_id),
  constraint dependencies_not_self_check check (predecessor_id <> successor_id),
  constraint dependencies_predecessor_same_project_fk
    foreign key (project_id, predecessor_id)
    references gantt.tasks (project_id, id)
    on delete cascade,
  constraint dependencies_successor_same_project_fk
    foreign key (project_id, successor_id)
    references gantt.tasks (project_id, id)
    on delete cascade
);

create index dependencies_project_id_idx on gantt.dependencies (project_id);
create index dependencies_predecessor_id_idx on gantt.dependencies (predecessor_id);
create index dependencies_successor_id_idx on gantt.dependencies (successor_id);

create or replace function gantt.prevent_dependency_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cycle boolean;
begin
  if new.predecessor_id = new.successor_id then
    raise exception 'dependency_self_reference' using errcode = '23514';
  end if;

  with recursive reachable(task_id) as (
    select new.successor_id
    union
    select d.successor_id
      from gantt.dependencies d
      join reachable r on d.predecessor_id = r.task_id
     where d.project_id = new.project_id
       and d.id <> new.id
  )
  select exists (select 1 from reachable where task_id = new.predecessor_id)
    into v_cycle;

  if v_cycle then
    raise exception 'dependency_cycle' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger dependencies_prevent_cycle
before insert or update of predecessor_id, successor_id, project_id on gantt.dependencies
for each row execute function gantt.prevent_dependency_cycle();

-- -----------------------------------------------------------------------------
-- compositions (visualizações combinadas de cronogramas)
-- -----------------------------------------------------------------------------
create table gantt.compositions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references gantt.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  description text not null default '',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index compositions_owner_id_idx on gantt.compositions (owner_id);

create trigger compositions_set_updated_at
before update on gantt.compositions
for each row execute function gantt.set_updated_at();

create trigger compositions_prevent_owner_change
before update of owner_id on gantt.compositions
for each row execute function gantt.prevent_owner_change();

create table gantt.composition_projects (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references gantt.compositions(id) on delete cascade,
  project_id uuid not null references gantt.projects(id) on delete cascade,
  display_order integer not null default 0,
  color text,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  constraint composition_projects_unique unique (composition_id, project_id)
);

create index composition_projects_composition_idx on gantt.composition_projects (composition_id, display_order);
create index composition_projects_project_idx on gantt.composition_projects (project_id);

-- -----------------------------------------------------------------------------
-- project_editors / composition_editors (autorizações por e-mail)
-- -----------------------------------------------------------------------------
create table gantt.project_editors (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references gantt.projects(id) on delete cascade,
  user_id uuid not null references gantt.profiles(id) on delete cascade,
  authorized_email text not null check (authorized_email = lower(btrim(authorized_email))),
  granted_by uuid not null references gantt.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references gantt.profiles(id) on delete set null,
  constraint project_editors_revoked_after_created_check check (revoked_at is null or revoked_at >= created_at)
);

create unique index project_editors_active_unique
  on gantt.project_editors (project_id, user_id) where revoked_at is null;
create index project_editors_user_active_idx
  on gantt.project_editors (user_id) where revoked_at is null;

create table gantt.composition_editors (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references gantt.compositions(id) on delete cascade,
  user_id uuid not null references gantt.profiles(id) on delete cascade,
  authorized_email text not null check (authorized_email = lower(btrim(authorized_email))),
  granted_by uuid not null references gantt.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references gantt.profiles(id) on delete set null,
  constraint composition_editors_revoked_after_created_check check (revoked_at is null or revoked_at >= created_at)
);

create unique index composition_editors_active_unique
  on gantt.composition_editors (composition_id, user_id) where revoked_at is null;
create index composition_editors_user_active_idx
  on gantt.composition_editors (user_id) where revoked_at is null;

-- -----------------------------------------------------------------------------
-- Perfis: backfill dos usuários existentes + gatilho em auth.users
-- -----------------------------------------------------------------------------
create or replace function gantt.handle_auth_user_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(new.email, ''));
  v_name text;
begin
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'nome'), ''),
    nullif(split_part(v_email, '@', 1), ''),
    'Usuário'
  );

  insert into gantt.profiles (id, display_name, email)
  values (new.id, v_name, nullif(v_email, ''))
  on conflict (id) do update
    set email = excluded.email;

  return new;
end;
$$;

drop trigger if exists gantt_on_auth_user_change on auth.users;
create trigger gantt_on_auth_user_change
after insert or update of email on auth.users
for each row execute function gantt.handle_auth_user_change();

insert into gantt.profiles (id, display_name, email)
select
  u.id,
  coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'nome'), ''),
    nullif(split_part(lower(coalesce(u.email, '')), '@', 1), ''),
    'Usuário'
  ),
  lower(nullif(u.email, ''))
from auth.users u
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- Funções de checagem de permissão (usadas nas políticas RLS)
-- -----------------------------------------------------------------------------
create or replace function gantt.is_project_editor(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from gantt.projects p
       where p.id = p_project_id
         and p.owner_id = (select auth.uid())
    )
    or exists (
      select 1 from gantt.project_editors e
       where e.project_id = p_project_id
         and e.user_id = (select auth.uid())
         and e.revoked_at is null
    );
$$;

create or replace function gantt.is_composition_editor(p_composition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from gantt.compositions c
       where c.id = p_composition_id
         and c.owner_id = (select auth.uid())
    )
    or exists (
      select 1 from gantt.composition_editors e
       where e.composition_id = p_composition_id
         and e.user_id = (select auth.uid())
         and e.revoked_at is null
    );
$$;

-- -----------------------------------------------------------------------------
-- RPCs de gerenciamento de editores de cronograma (somente proprietário)
-- -----------------------------------------------------------------------------
create or replace function gantt.grant_project_editor(p_project_id uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user record;
  v_editor_id uuid;
  v_display_name text;
  v_created_at timestamptz;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select p.owner_id into v_owner from gantt.projects p where p.id = p_project_id;
  if not found then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'not_project_owner' using errcode = '42501';
  end if;

  if v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  select u.id, u.email, u.raw_user_meta_data
    into v_user
    from auth.users u
   where lower(u.email) = v_email
   limit 1;
  if not found then
    raise exception 'email_not_registered' using errcode = 'P0002';
  end if;

  if v_user.id = v_uid then
    raise exception 'cannot_grant_self' using errcode = '22023';
  end if;

  if exists (
    select 1 from gantt.project_editors e
     where e.project_id = p_project_id
       and e.user_id = v_user.id
       and e.revoked_at is null
  ) then
    raise exception 'already_editor' using errcode = '23505';
  end if;

  v_display_name := coalesce(
    nullif(btrim(v_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(v_user.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(v_user.raw_user_meta_data ->> 'nome'), ''),
    nullif(split_part(v_email, '@', 1), ''),
    'Usuário'
  );

  -- Garante o perfil mesmo que o usuário seja muito recente.
  insert into gantt.profiles (id, display_name, email)
  values (v_user.id, v_display_name, v_email)
  on conflict (id) do nothing;

  insert into gantt.project_editors (project_id, user_id, authorized_email, granted_by)
  values (p_project_id, v_user.id, v_email, v_uid)
  returning id, created_at into v_editor_id, v_created_at;

  return jsonb_build_object(
    'id', v_editor_id,
    'user_id', v_user.id,
    'display_name', v_display_name,
    'authorized_email', v_email,
    'created_at', v_created_at
  );
end;
$$;

create or replace function gantt.revoke_project_editor(p_project_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select p.owner_id into v_owner from gantt.projects p where p.id = p_project_id;
  if not found then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'not_project_owner' using errcode = '42501';
  end if;

  update gantt.project_editors
     set revoked_at = now(), revoked_by = v_uid
   where project_id = p_project_id
     and user_id = p_user_id
     and revoked_at is null;

  return found;
end;
$$;

create or replace function gantt.list_project_editors(p_project_id uuid)
returns table (
  editor_user_id uuid,
  display_name text,
  authorized_email text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select p.owner_id into v_owner from gantt.projects p where p.id = p_project_id;
  if not found then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'not_project_owner' using errcode = '42501';
  end if;

  return query
    select e.user_id, pr.display_name, e.authorized_email, e.created_at
      from gantt.project_editors e
      join gantt.profiles pr on pr.id = e.user_id
     where e.project_id = p_project_id
       and e.revoked_at is null
     order by e.created_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPCs de gerenciamento de editores de composição (somente proprietário)
-- -----------------------------------------------------------------------------
create or replace function gantt.grant_composition_editor(p_composition_id uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user record;
  v_editor_id uuid;
  v_display_name text;
  v_created_at timestamptz;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select c.owner_id into v_owner from gantt.compositions c where c.id = p_composition_id;
  if not found then
    raise exception 'composition_not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'not_composition_owner' using errcode = '42501';
  end if;

  if v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  select u.id, u.email, u.raw_user_meta_data
    into v_user
    from auth.users u
   where lower(u.email) = v_email
   limit 1;
  if not found then
    raise exception 'email_not_registered' using errcode = 'P0002';
  end if;

  if v_user.id = v_uid then
    raise exception 'cannot_grant_self' using errcode = '22023';
  end if;

  if exists (
    select 1 from gantt.composition_editors e
     where e.composition_id = p_composition_id
       and e.user_id = v_user.id
       and e.revoked_at is null
  ) then
    raise exception 'already_editor' using errcode = '23505';
  end if;

  v_display_name := coalesce(
    nullif(btrim(v_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(v_user.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(v_user.raw_user_meta_data ->> 'nome'), ''),
    nullif(split_part(v_email, '@', 1), ''),
    'Usuário'
  );

  insert into gantt.profiles (id, display_name, email)
  values (v_user.id, v_display_name, v_email)
  on conflict (id) do nothing;

  insert into gantt.composition_editors (composition_id, user_id, authorized_email, granted_by)
  values (p_composition_id, v_user.id, v_email, v_uid)
  returning id, created_at into v_editor_id, v_created_at;

  return jsonb_build_object(
    'id', v_editor_id,
    'user_id', v_user.id,
    'display_name', v_display_name,
    'authorized_email', v_email,
    'created_at', v_created_at
  );
end;
$$;

create or replace function gantt.revoke_composition_editor(p_composition_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select c.owner_id into v_owner from gantt.compositions c where c.id = p_composition_id;
  if not found then
    raise exception 'composition_not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'not_composition_owner' using errcode = '42501';
  end if;

  update gantt.composition_editors
     set revoked_at = now(), revoked_by = v_uid
   where composition_id = p_composition_id
     and user_id = p_user_id
     and revoked_at is null;

  return found;
end;
$$;

create or replace function gantt.list_composition_editors(p_composition_id uuid)
returns table (
  editor_user_id uuid,
  display_name text,
  authorized_email text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select c.owner_id into v_owner from gantt.compositions c where c.id = p_composition_id;
  if not found then
    raise exception 'composition_not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'not_composition_owner' using errcode = '42501';
  end if;

  return query
    select e.user_id, pr.display_name, e.authorized_email, e.created_at
      from gantt.composition_editors e
      join gantt.profiles pr on pr.id = e.user_id
     where e.composition_id = p_composition_id
       and e.revoked_at is null
     order by e.created_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table gantt.profiles enable row level security;
alter table gantt.projects enable row level security;
alter table gantt.tasks enable row level security;
alter table gantt.dependencies enable row level security;
alter table gantt.compositions enable row level security;
alter table gantt.composition_projects enable row level security;
alter table gantt.project_editors enable row level security;
alter table gantt.composition_editors enable row level security;

-- profiles: todos autenticados leem; cada um atualiza apenas o próprio nome.
create policy profiles_select_authenticated on gantt.profiles
  for select to authenticated using (true);
create policy profiles_update_own on gantt.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- projects
create policy projects_select_authenticated on gantt.projects
  for select to authenticated using (true);
create policy projects_insert_own on gantt.projects
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy projects_update_editors on gantt.projects
  for update to authenticated
  using (gantt.is_project_editor(id))
  with check (gantt.is_project_editor(id));
create policy projects_delete_owner on gantt.projects
  for delete to authenticated using (owner_id = (select auth.uid()));

-- tasks
create policy tasks_select_authenticated on gantt.tasks
  for select to authenticated using (true);
create policy tasks_insert_editors on gantt.tasks
  for insert to authenticated with check (gantt.is_project_editor(project_id));
create policy tasks_update_editors on gantt.tasks
  for update to authenticated
  using (gantt.is_project_editor(project_id))
  with check (gantt.is_project_editor(project_id));
create policy tasks_delete_editors on gantt.tasks
  for delete to authenticated using (gantt.is_project_editor(project_id));

-- dependencies
create policy dependencies_select_authenticated on gantt.dependencies
  for select to authenticated using (true);
create policy dependencies_insert_editors on gantt.dependencies
  for insert to authenticated with check (gantt.is_project_editor(project_id));
create policy dependencies_update_editors on gantt.dependencies
  for update to authenticated
  using (gantt.is_project_editor(project_id))
  with check (gantt.is_project_editor(project_id));
create policy dependencies_delete_editors on gantt.dependencies
  for delete to authenticated using (gantt.is_project_editor(project_id));

-- compositions
create policy compositions_select_authenticated on gantt.compositions
  for select to authenticated using (true);
create policy compositions_insert_own on gantt.compositions
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy compositions_update_editors on gantt.compositions
  for update to authenticated
  using (gantt.is_composition_editor(id))
  with check (gantt.is_composition_editor(id));
create policy compositions_delete_owner on gantt.compositions
  for delete to authenticated using (owner_id = (select auth.uid()));

-- composition_projects
create policy composition_projects_select_authenticated on gantt.composition_projects
  for select to authenticated using (true);
create policy composition_projects_insert_editors on gantt.composition_projects
  for insert to authenticated with check (gantt.is_composition_editor(composition_id));
create policy composition_projects_update_editors on gantt.composition_projects
  for update to authenticated
  using (gantt.is_composition_editor(composition_id))
  with check (gantt.is_composition_editor(composition_id));
create policy composition_projects_delete_editors on gantt.composition_projects
  for delete to authenticated using (gantt.is_composition_editor(composition_id));

-- editores: leitura direta apenas pelo proprietário (escrita somente via RPC)
create policy project_editors_select_owner on gantt.project_editors
  for select to authenticated using (
    exists (
      select 1 from gantt.projects p
       where p.id = project_editors.project_id
         and p.owner_id = (select auth.uid())
    )
  );

create policy composition_editors_select_owner on gantt.composition_editors
  for select to authenticated using (
    exists (
      select 1 from gantt.compositions c
       where c.id = composition_editors.composition_id
         and c.owner_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- Privilégios (mínimos necessários; RLS restringe as linhas)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema gantt from public, anon, authenticated;

grant select on
  gantt.profiles,
  gantt.projects,
  gantt.tasks,
  gantt.dependencies,
  gantt.compositions,
  gantt.composition_projects,
  gantt.project_editors,
  gantt.composition_editors
to authenticated;

grant insert, update, delete on
  gantt.projects,
  gantt.tasks,
  gantt.dependencies,
  gantt.compositions,
  gantt.composition_projects
to authenticated;

grant update (display_name) on gantt.profiles to authenticated;

grant all on all tables in schema gantt to service_role;

-- Funções: nada para PUBLIC/anon; apenas as RPCs/checagens para authenticated.
revoke all on all functions in schema gantt from public, anon, authenticated;

grant execute on function gantt.is_project_editor(uuid) to authenticated, service_role;
grant execute on function gantt.is_composition_editor(uuid) to authenticated, service_role;
grant execute on function gantt.grant_project_editor(uuid, text) to authenticated;
grant execute on function gantt.revoke_project_editor(uuid, uuid) to authenticated;
grant execute on function gantt.list_project_editors(uuid) to authenticated;
grant execute on function gantt.grant_composition_editor(uuid, text) to authenticated;
grant execute on function gantt.revoke_composition_editor(uuid, uuid) to authenticated;
grant execute on function gantt.list_composition_editors(uuid) to authenticated;

grant all on all functions in schema gantt to service_role;

notify pgrst, 'reload schema';
