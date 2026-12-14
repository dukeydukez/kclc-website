-- KCLC staff portal (Phase 2): the 2027 ministry plan tracker.
--
-- Access model
--   * One row per ministry. A definer trigger adds it when a ministry is
--     created, and this migration backfills the ministries that already exist.
--     Nobody inserts or deletes rows through the API.
--   * Leadership and admins read and update every row. A ministry's leads read
--     and update their own ministry's row and may set any status, Final
--     included. Team members, other staff and anyone not approved read nothing.
--   * API callers change only status and file_id. The guard stamps updated_by
--     and updated_at whenever either changes (updated_at null means the row has
--     never changed) and refuses a status portal.can_set_plan_status rejects
--     (SQLSTATE 42501). Like portal.guard_forum_thread it runs as the caller, so
--     current_user tells API roles apart from trusted writers.
--   * The plan file must sit in a folder that belongs to this ministry. A
--     church-wide folder (ministry_id null) or another ministry's folder is
--     refused for every writer, the service role included (SQLSTATE 23514).
--     The lookup runs as the caller, so a file they can't see is refused too.
--   * Status and file changes are audited in public.audit_log as plan.status
--     and plan.file, target_type 'ministry'.
--   * The table carries the restrictive portal.mfa_satisfied() gate.

-- Enums ----------------------------------------------------------------------
create type public.plan_status as enum ('not_started', 'initial', 'revised', 'final');

-- Table ----------------------------------------------------------------------
create table public.ministry_plans (
  ministry_id uuid primary key references public.ministries (id) on delete cascade,
  status public.plan_status not null default 'not_started',
  file_id uuid references public.files (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz,
  created_at timestamptz not null default now()
);

create index ministry_plans_file_idx on public.ministry_plans (file_id) where file_id is not null;

-- Helpers --------------------------------------------------------------------

-- Leadership and admins set any status on any row; a ministry's leads set any
-- status on their own row (Question 2: leads may mark their own plan Final).
-- The status argument keeps the signature stable if Final is ever restricted.
create function portal.can_set_plan_status(ministry uuid, status public.plan_status)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select status is not null
     and (portal.is_leadership() or portal.is_lead(ministry))
$$;

-- Triggers -------------------------------------------------------------------

-- Every new ministry starts with a Not started plan. SECURITY DEFINER because
-- nobody calling through the API has insert on ministry_plans.
create function portal.ensure_ministry_plan()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.ministry_plans (ministry_id) values (new.id)
  on conflict (ministry_id) do nothing;
  return new;
end
$$;

create trigger ensure_ministry_plan
  after insert on public.ministries
  for each row execute function portal.ensure_ministry_plan();

-- Runs as the caller (no security definer) so current_user tells API roles
-- apart; the service role, definer triggers, foreign-key actions and
-- migrations are trusted.
create function portal.guard_ministry_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  file_ministry uuid;
begin
  if api then
    if new.ministry_id is distinct from old.ministry_id
       or new.created_at is distinct from old.created_at then
      raise exception 'plan ministry and created date are read-only' using errcode = '42501';
    end if;
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;

    if new.status is distinct from old.status
       and not portal.can_set_plan_status(new.ministry_id, new.status) then
      raise exception 'you cannot set this plan status' using errcode = '42501';
    end if;
  end if;

  if new.file_id is not null and new.file_id is distinct from old.file_id then
    select fo.ministry_id into file_ministry
    from public.files fi
    join public.folders fo on fo.id = fi.folder_id
    where fi.id = new.file_id;
    if file_ministry is null or file_ministry is distinct from new.ministry_id then
      raise exception 'plan file must be in this ministry’s folder' using errcode = '23514';
    end if;
  end if;

  if new.status is distinct from old.status or new.file_id is distinct from old.file_id then
    new.updated_by := (select auth.uid());
    new.updated_at := now();
  end if;

  return new;
end
$$;

create trigger guard_ministry_plan
  before update on public.ministry_plans
  for each row execute function portal.guard_ministry_plan();

-- Status and file changes are audited, whoever makes them. SECURITY DEFINER
-- because `authenticated` has no insert on audit_log.
create function portal.audit_ministry_plan()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if new.status is distinct from old.status then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'plan.status', 'ministry', new.ministry_id,
            jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if new.file_id is distinct from old.file_id then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'plan.file', 'ministry', new.ministry_id,
            jsonb_build_object('from', old.file_id, 'to', new.file_id));
  end if;
  return new;
end
$$;

create trigger audit_ministry_plan
  after update of status, file_id on public.ministry_plans
  for each row execute function portal.audit_ministry_plan();

-- Backfill: every ministry that already exists gets its Not started row.
insert into public.ministry_plans (ministry_id)
select m.id from public.ministries m
on conflict (ministry_id) do nothing;

-- Function privileges: revoke first, then grant only what callers need.
revoke all on function
  portal.can_set_plan_status(uuid, public.plan_status),
  portal.ensure_ministry_plan(),
  portal.guard_ministry_plan(),
  portal.audit_ministry_plan()
from public, anon, authenticated;
grant execute on function portal.can_set_plan_status(uuid, public.plan_status)
  to authenticated, service_role;

-- Table privileges -----------------------------------------------------------
revoke all on public.ministry_plans from public, anon, authenticated;
grant select, update on public.ministry_plans to authenticated;
grant all on public.ministry_plans to service_role;

-- Row level security ---------------------------------------------------------
alter table public.ministry_plans enable row level security;

create policy ministry_plans_mfa_gate on public.ministry_plans as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

-- ministry_id can't change (the guard refuses it), so the new row of a lead's
-- update passes this same check and the SELECT policy.
create policy ministry_plans_select on public.ministry_plans
  for select to authenticated
  using ((select portal.is_leadership()) or portal.is_lead(ministry_id));

create policy ministry_plans_update on public.ministry_plans
  for update to authenticated
  using ((select portal.is_leadership()) or portal.is_lead(ministry_id))
  with check ((select portal.is_leadership()) or portal.is_lead(ministry_id));
