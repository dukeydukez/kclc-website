-- KCLC staff portal: identity, ministries, membership and audit.
--
-- Access model
--   * Only `approved` people read portal data. Pending, declined and suspended
--     people read their own profile row and nothing else, even with a valid session.
--   * Admin and leadership must be at aal2 once their mfa_required_from date
--     arrives. A RESTRICTIVE policy using portal.mfa_satisfied() sits on every table.
--   * Helpers live in the `portal` schema (not exposed through the Data API), are
--     SECURITY DEFINER with an empty search_path, and are owned by the migration
--     role, which owns the tables, so they read profiles without recursing through RLS.

create schema if not exists portal;
revoke all on schema portal from public;
grant usage on schema portal to authenticated, service_role;

-- Enums ----------------------------------------------------------------------
create type public.church_role as enum ('admin', 'leadership', 'staff', 'member');
create type public.account_status as enum ('pending', 'approved', 'declined', 'suspended');
create type public.ministry_role as enum ('lead', 'team');

-- Tables ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 200),
  email text not null default '' check (char_length(email) <= 320),
  phone text check (char_length(phone) <= 40),
  role_title text check (char_length(role_title) <= 200),
  requested_ministries text[] not null default '{}' check (cardinality(requested_ministries) <= 50),
  status public.account_status not null default 'pending',
  church_role public.church_role not null default 'staff',
  email_confirmed boolean not null default false,
  mfa_required_from date,
  keep_signed_in_default boolean not null default false,
  directory_show_email boolean not null default false,
  directory_show_phone boolean not null default false,
  email_announcements boolean not null default true,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create index profiles_status_idx on public.profiles (status);

create table public.ministries (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  sort_order integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.ministry_members (
  ministry_id uuid not null references public.ministries (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.ministry_role not null default 'team',
  created_at timestamptz not null default now(),
  primary key (ministry_id, profile_id)
);

create index ministry_members_profile_idx on public.ministry_members (profile_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_created_at_idx on public.audit_log (created_at desc);
create index audit_log_target_idx on public.audit_log (target_type, target_id);

-- Helpers --------------------------------------------------------------------
create function portal.is_approved()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'approved'
  )
$$;

create function portal.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'approved'
      and p.church_role = 'admin'
  )
$$;

create function portal.is_leadership()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'approved'
      and p.church_role in ('admin', 'leadership')
  )
$$;

create function portal.is_member(ministry uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ministry_members m
    join public.profiles p on p.id = m.profile_id
    where m.ministry_id = ministry
      and m.profile_id = (select auth.uid())
      and p.status = 'approved'
  )
$$;

create function portal.is_lead(ministry uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ministry_members m
    join public.profiles p on p.id = m.profile_id
    where m.ministry_id = ministry
      and m.profile_id = (select auth.uid())
      and m.role = 'lead'
      and p.status = 'approved'
  )
$$;

-- True unless the caller is approved admin/leadership whose two-factor date has
-- arrived and whose session isn't aal2. Tasks 3 and 4 reuse this in their own
-- restrictive policies.
create function portal.mfa_satisfied()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    or not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.status = 'approved'
        and p.church_role in ('admin', 'leadership')
        and p.mfa_required_from is not null
        and p.mfa_required_from <= (now() at time zone 'America/Toronto')::date
    )
$$;

-- The caller's own access facts, for the session proxy. Deliberately NOT gated
-- by mfa_satisfied(): leadership at aal1 past their date must still learn they
-- need to verify, and suspended people must learn they're suspended.
create function portal.my_access()
returns table (
  status public.account_status,
  church_role public.church_role,
  mfa_required_from date
)
language sql stable security definer
set search_path = ''
as $$
  select p.status, p.church_role, p.mfa_required_from
  from public.profiles p
  where p.id = (select auth.uid())
$$;

-- Contact details respect the directory flags. Direct SELECT on profiles.email
-- and profiles.phone is revoked from `authenticated`; this is the only way in.
-- Each field is null unless that person opted in, the caller is that person, or
-- the caller is an admin. Returns no row unless the caller is approved and past
-- the two-factor gate, and the target is a profile the caller may see.
create function portal.profile_contact(p_profile uuid)
returns table (email text, phone text)
language sql stable security definer
set search_path = ''
as $$
  with caller as (
    select (select auth.uid()) as id,
           portal.is_admin() as admin
  )
  select
    case when p.directory_show_email or p.id = c.id or c.admin then p.email end,
    case when p.directory_show_phone or p.id = c.id or c.admin then p.phone end
  from public.profiles p, caller c
  where p.id = p_profile
    and portal.is_approved()
    and portal.mfa_satisfied()
    and (p.status = 'approved' or p.id = c.id or c.admin)
$$;

-- Triggers -------------------------------------------------------------------

-- New auth user -> pending profile from sign-up metadata.
create function portal.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  requested text[] := '{}';
begin
  if jsonb_typeof(meta -> 'requested_ministries') = 'array' then
    select coalesce(array_agg(left(v, 120)), '{}')
      into requested
      from (
        select jsonb_array_elements_text(meta -> 'requested_ministries') as v
        limit 50
      ) s;
  end if;

  insert into public.profiles (id, email, full_name, phone, role_title, requested_ministries, email_confirmed)
  values (
    new.id,
    left(coalesce(new.email, ''), 320),
    left(coalesce(trim(meta ->> 'full_name'), ''), 200),
    left(nullif(trim(meta ->> 'phone'), ''), 40),
    left(nullif(trim(meta ->> 'role_title'), ''), 200),
    requested,
    new.email_confirmed_at is not null
  );
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function portal.handle_new_user();

-- Keep email and email_confirmed in step with auth.users.
create function portal.handle_user_updated()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.profiles
     set email_confirmed = new.email_confirmed_at is not null,
         email = left(coalesce(new.email, ''), 320)
   where id = new.id;
  return new;
end
$$;

create trigger on_auth_user_updated
  after update of email_confirmed_at, email on auth.users
  for each row execute function portal.handle_user_updated();

-- People may edit their own contact and directory fields only. Status, roles,
-- the two-factor date and approval stamps need an admin. Identity fields that
-- mirror auth.users can't be changed through the API at all.
-- Runs as the caller (no security definer) so current_user tells API roles
-- apart from trusted writers: our own definer triggers and service_role.
create function portal.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.email_confirmed is distinct from old.email_confirmed
     or new.created_at is distinct from old.created_at then
    raise exception 'profile identity fields are read-only' using errcode = '42501';
  end if;

  if (new.status is distinct from old.status
      or new.church_role is distinct from old.church_role
      or new.mfa_required_from is distinct from old.mfa_required_from
      or new.approved_by is distinct from old.approved_by
      or new.approved_at is distinct from old.approved_at)
     and not portal.is_admin() then
    raise exception 'only an admin can change status, roles or two-factor settings'
      using errcode = '42501';
  end if;

  if new.status = 'approved' and old.status is distinct from 'approved' then
    new.approved_by := (select auth.uid());
    new.approved_at := now();
  end if;

  return new;
end
$$;

create trigger guard_profile_update
  before update on public.profiles
  for each row execute function portal.guard_profile_update();

-- Status and role changes are audited, whoever makes them.
create function portal.audit_profile_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if new.status is distinct from old.status then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'profile.status', 'profile', new.id,
            jsonb_build_object('from', old.status, 'to', new.status));
  end if;

  if new.church_role is distinct from old.church_role then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'profile.church_role', 'profile', new.id,
            jsonb_build_object('from', old.church_role, 'to', new.church_role));
  end if;

  return new;
end
$$;

create trigger audit_profile_change
  after update of status, church_role on public.profiles
  for each row execute function portal.audit_profile_change();

-- Function privileges: helpers are callable by signed-in users (RLS needs
-- that); trigger functions are not callable by anyone through the API.
revoke all on all functions in schema portal from public;
grant execute on function
  portal.is_approved(),
  portal.is_admin(),
  portal.is_leadership(),
  portal.is_member(uuid),
  portal.is_lead(uuid),
  portal.mfa_satisfied(),
  portal.my_access(),
  portal.profile_contact(uuid)
to authenticated, service_role;

-- Table privileges -----------------------------------------------------------
-- Explicit, so behaviour doesn't depend on the project's default privileges.
-- RLS then narrows these to rows.
revoke all on public.profiles, public.ministries, public.ministry_members, public.audit_log
  from anon, authenticated;
-- profiles: no column SELECT on email or phone (see portal.profile_contact).
grant select (
  id, full_name, role_title, requested_ministries, status, church_role,
  email_confirmed, mfa_required_from, keep_signed_in_default,
  directory_show_email, directory_show_phone, email_announcements,
  approved_by, approved_at, created_at
) on public.profiles to authenticated;
grant update on public.profiles to authenticated;
grant select, insert, update, delete on public.ministries, public.ministry_members to authenticated;
grant select on public.audit_log to authenticated;
grant all on public.profiles, public.ministries, public.ministry_members, public.audit_log
  to service_role;

-- Row level security ---------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.ministries enable row level security;
alter table public.ministry_members enable row level security;
alter table public.audit_log enable row level security;

-- Two-factor gate (restrictive: ANDed with every permissive policy).
create policy profiles_mfa_gate on public.profiles as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy ministries_mfa_gate on public.ministries as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy ministry_members_mfa_gate on public.ministry_members as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy audit_log_mfa_gate on public.audit_log as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

-- profiles
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or ((select portal.is_approved()) and status = 'approved')
    or (select portal.is_admin())
  );

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select portal.is_approved()))
  with check (id = (select auth.uid()));

create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select portal.is_admin()))
  with check ((select portal.is_admin()));

-- ministries
create policy ministries_select on public.ministries
  for select to authenticated
  using ((select portal.is_approved()));

create policy ministries_admin_write on public.ministries
  for all to authenticated
  using ((select portal.is_admin()))
  with check ((select portal.is_admin()));

-- ministry_members
create policy ministry_members_select on public.ministry_members
  for select to authenticated
  using ((select portal.is_approved()));

create policy ministry_members_admin_write on public.ministry_members
  for all to authenticated
  using ((select portal.is_admin()))
  with check ((select portal.is_admin()));

-- audit_log: read by admins; written only by security definer triggers/functions.
create policy audit_log_select on public.audit_log
  for select to authenticated
  using ((select portal.is_admin()));
