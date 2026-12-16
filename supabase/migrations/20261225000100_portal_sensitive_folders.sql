-- KCLC staff portal: sensitive folders, part 1 of 3 (flag, unlocks,
-- visibility, policies, membership guard). Spec:
-- docs/superpowers/specs/2026-12-16-sensitive-folders-design.md.
--
-- Decision (Dwayne, December 16, 2026): a super admin can mark a ministry
-- folder sensitive (Altar Call, Intercession). Only that ministry's approved
-- members and super admins can open it, and only within 15 minutes of entering
-- their own two-step code on the unlock screen.
--
-- 1. public.folders.sensitive, default false. Check
--    folders_sensitive_ministry_only: only ministry folders can be sensitive.
--    portal.guard_folder_sensitive() runs as the caller (no security definer,
--    the repo convention for API guards) and reads only old and new. For anon
--    and authenticated it refuses (42501): inserting a sensitive folder,
--    changing the flag, moving a sensitive folder (ministry_id or visibility),
--    and deleting a sensitive folder unless portal.can_manage_sensitive(). No
--    setting opens it: portal.set_folder_sensitive is security definer, so
--    inside it current_user is the owner and the guard lets it through.
-- 2. public.sensitive_unlocks (person, session, folder, unlocked_at): RLS on,
--    no policies, nothing granted to the API roles but service_role. Written
--    only by portal.grant_sensitive_unlock (service_role only, called by the
--    unlock server action after Supabase Auth accepts the code). An unlock
--    lasts portal.sensitive_unlock_window() (15 minutes, fixed) from
--    unlocked_at, in database time, for that person, session and folder only.
--    portal.lock_my_sensitive_folders() deletes the caller's rows ("Lock now").
--    The record row written on unlock comes in part 2, which recreates
--    grant_sensitive_unlock.
-- 3. The session is read in one place, portal.current_session_id(), from the
--    JWT session_id claim (null when absent or not a UUID). Task 2 proved on
--    staging that storage policies see the same claims
--    (docs/portal/research/2026-12-sensitive-folders-proof.md).
-- 4. Recreated from their latest bodies, same signatures:
--      can_see_folder     20261214000200 lines 91 to 106. A sensitive folder:
--                         a member of its ministry or a super admin. Leadership
--                         and content admins no longer match.
--      can_upload_to      20261215001400 lines 25 to 51. A sensitive folder
--                         also needs a current unlock.
--      can_manage_folder  20261214000200 lines 125 onward. A sensitive folder:
--                         a lead of its ministry or a super admin (not a content
--                         admin), with a current unlock.
--      guard_ministry_plan 20261215000200 lines 75 to 115. Refuses (22023) a
--                         file_id in a sensitive folder, checked before the
--                         ministry lookup.
--      mfa_satisfied      20261215001500. Also false at aal1 for an approved
--                         member of a ministry that owns a sensitive folder,
--                         with no date grace.
--      my_access          20261223000100. Gains sensitive_member boolean. A
--                         returned column can't change with create or replace,
--                         so it is dropped, created and granted again. The
--                         rollback draft must do the same (drop, create with
--                         the old columns, grant), not create or replace.
-- 5. Membership guard: portal.guard_sensitive_membership(), invoker, before
--    insert, update or delete on public.ministry_members. For anon and
--    authenticated without portal.can_manage_sensitive(), it refuses (42501) any
--    change touching a ministry (old or new) for which the definer helper
--    portal.ministry_has_sensitive_folder() is true. The helper is definer
--    because RLS hides a sensitive folder from the content admin the guard is
--    there to stop. offboard_person (definer) and trusted roles pass.
-- 6. portal.set_folder_sensitive(folder, on), definer: 42501 unless
--    can_manage_sensitive(); 22023 for an unknown folder or turning on a folder
--    that isn't a ministry folder; 23514 when turning on a folder that holds an
--    Updates attachment (files.post_id) or a plan's Word file
--    (ministry_plans.file_id). Writes audit_log 'folder.sensitive' with detail
--    { on, members } (approved member ids at that moment, no folder name).
-- 7. Restrictive policies: files_sensitive_insert (live unlock, no post_id),
--    files_sensitive_delete (live unlock), portal_files_sensitive_insert (live
--    unlock), and folders_sensitive_select (can_see_folder for a sensitive
--    folder). The last one isn't in the spec's list: folders_admin_write is
--    "for all", so it also lets content admins select every folder, and
--    without it they would still see (and could rename) a sensitive folder.
--    Postgres applies select policies to an update or delete only when the
--    statement reads columns (where, returning, or a set expression that
--    references one), so an update or delete with no where clause would
--    still reach a sensitive folder through folders_admin_write. Two more
--    restrictive policies close that: folders_sensitive_write (for update)
--    and folders_sensitive_delete (for delete), both using the same
--    condition, which a restrictive policy applies with or without a where
--    clause. The delete one sits beside guard_folder_sensitive's delete
--    branch as defence in depth: a sensitive row is filtered out before the
--    trigger sees it. The files and storage
--    select policies and the storage delete policy need the access record and
--    come in part 2.
-- 8. portal.current_unlock_until(folder): the end of the caller's live unlock
--    on this session, or null unless the caller is a member or super admin
--    with one. The unlocked banner reads it.
-- 9. Security review fixes (December 16, 2026):
--      H1  grant_sensitive_unlock(profile, session, folder, factor) grants only
--          when portal.sensitive_factor_ready(profile, factor): the person has
--          exactly one verified factor in auth.mfa_factors, it is the TOTP
--          factor the action just verified, and it was enrolled at least 24
--          hours ago. Otherwise it returns null (part 2 records the refusal).
--          A hijacked aal2 session that swaps in its own authenticator, or a
--          first enrolment by whoever holds the password, waits a day.
--      M1  portal.can_manage_sensitive(): an approved super admin whose own
--          session is aal2, with no two-step date grace. It gates the
--          Sensitive switch, the membership guard and deleting a sensitive
--          folder (and the record's select policy in part 2), instead of
--          can_manage_people(), which admits aal1 inside the grace window.
--      Sign-out (code review M1)  portal.lock_my_session_sensitive_folders()
--          ends the caller's unlocks on this session only. Part 2 recreates
--          it to record a lock row for each.
--
-- Errors: refusals 42501, bad arguments 22023, failed checks 23514.
-- Privileges: revoke first, then grant explicitly. Trigger functions get no
-- execute grant.

-- 1 ---------------------------------------------------------------------------
alter table public.folders
  add column sensitive boolean not null default false;

alter table public.folders
  add constraint folders_sensitive_ministry_only check (not sensitive or visibility = 'ministry');

-- 2 ---------------------------------------------------------------------------
create table public.sensitive_unlocks (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null,
  folder_id uuid not null references public.folders (id) on delete cascade,
  unlocked_at timestamptz not null default now()
);

create index sensitive_unlocks_lookup_idx
  on public.sensitive_unlocks (profile_id, session_id, folder_id, unlocked_at desc);
create index sensitive_unlocks_folder_idx on public.sensitive_unlocks (folder_id);

alter table public.sensitive_unlocks enable row level security;
revoke all on public.sensitive_unlocks from public, anon, authenticated, service_role;
grant select, insert, delete on public.sensitive_unlocks to service_role;

-- Helpers ---------------------------------------------------------------------
create function portal.sensitive_unlock_window()
returns interval
language sql immutable
set search_path = ''
as $$
  select interval '15 minutes'
$$;

-- 3: the only place the session claim is read.
create function portal.current_session_id()
returns uuid
language sql stable
set search_path = ''
as $$
  select case
    when (select auth.jwt()) ->> 'session_id'
         ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then ((select auth.jwt()) ->> 'session_id')::uuid
  end
$$;

create function portal.folder_is_sensitive(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.folders f where f.id = folder and f.sensitive)
$$;

create function portal.ministry_has_sensitive_folder(p_ministry uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.folders f where f.ministry_id = p_ministry and f.sensitive)
$$;

-- 9: an approved super admin on an aal2 session. No two-step date grace.
create function portal.can_manage_sensitive()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_super_admin() and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

-- 9 (H1): the person's one and only verified factor is this TOTP factor,
-- enrolled at least 24 hours ago.
create function portal.sensitive_factor_ready(p_profile uuid, p_factor uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (
      select count(*) from auth.mfa_factors f
      where f.user_id = p_profile and f.status = 'verified'
    ) = 1
    and exists (
      select 1 from auth.mfa_factors f
      where f.id = p_factor
        and f.user_id = p_profile
        and f.status = 'verified'
        and f.factor_type = 'totp'
        and f.created_at <= now() - interval '24 hours'
    )
$$;

-- The caller's newest live unlock for this folder on this session, or null.
create function portal.current_unlock(p_folder uuid)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select u.id
  from public.sensitive_unlocks u
  where u.profile_id = (select auth.uid())
    and u.session_id = portal.current_session_id()
    and u.folder_id = p_folder
    and u.unlocked_at >= now() - portal.sensitive_unlock_window()
  order by u.unlocked_at desc
  limit 1
$$;

-- 4 ---------------------------------------------------------------------------
create or replace function portal.can_see_folder(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.folders f
    where f.id = folder
      and case f.visibility
            when 'all' then portal.is_approved()
            when 'leadership' then portal.is_leadership()
            when 'ministry' then
              case
                when f.sensitive then portal.is_member(f.ministry_id) or portal.is_super_admin()
                else portal.is_member(f.ministry_id) or portal.is_leadership()
              end
            else false
          end
  )
$$;

create or replace function portal.can_upload_to(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.folders f
    where f.id = folder
      and portal.can_see_folder(f.id)
      and (not f.sensitive or portal.current_unlock(f.id) is not null)
      and case
            when f.ministry_id is null then
              portal.is_leadership()
              or (
                f.visibility = 'all'
                and exists (
                  select 1
                  from public.ministry_members m
                  join public.profiles p on p.id = m.profile_id
                  where m.profile_id = (select auth.uid())
                    and m.role = 'lead'
                    and p.status = 'approved'
                )
              )
            else portal.is_member(f.ministry_id) or portal.is_leadership()
          end
  )
$$;

create or replace function portal.can_manage_folder(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when portal.folder_is_sensitive(folder) then
      (
        portal.is_super_admin()
        or exists (
          select 1 from public.folders f
          where f.id = folder and portal.is_lead(f.ministry_id)
        )
      )
      and portal.current_unlock(folder) is not null
    else
      portal.is_admin() or exists (
        select 1 from public.folders f
        where f.id = folder
          and f.ministry_id is not null
          and portal.is_lead(f.ministry_id)
      )
  end
$$;

create or replace function portal.guard_ministry_plan()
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
    if portal.folder_is_sensitive((select fi.folder_id from public.files fi where fi.id = new.file_id)) then
      raise exception 'a plan file can''t be in a sensitive folder' using errcode = '22023';
    end if;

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

create or replace function portal.mfa_satisfied()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    or (
      not exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid())
          and p.status = 'approved'
          and p.church_role in ('super_admin', 'admin', 'leadership')
          and coalesce(p.mfa_required_from, '-infinity'::date)
              <= (now() at time zone 'America/Toronto')::date
      )
      and not exists (
        select 1
        from public.ministry_members m
        join public.profiles p on p.id = m.profile_id
        join public.folders f on f.ministry_id = m.ministry_id and f.sensitive
        where m.profile_id = (select auth.uid())
          and p.status = 'approved'
      )
    )
$$;

drop function portal.my_access();
create function portal.my_access()
returns table (
  status public.account_status,
  church_role public.church_role,
  mfa_required_from date,
  email_announcements boolean,
  email_digest boolean,
  details_answered_at timestamptz,
  sensitive_member boolean
)
language sql stable security definer
set search_path = ''
as $$
  select p.status, p.church_role, p.mfa_required_from, p.email_announcements, p.email_digest,
         p.details_answered_at,
         p.status = 'approved' and exists (
           select 1
           from public.ministry_members m
           join public.folders f on f.ministry_id = m.ministry_id and f.sensitive
           where m.profile_id = p.id
         )
  from public.profiles p
  where p.id = (select auth.uid())
$$;

-- New checks ------------------------------------------------------------------
create function portal.can_open_sensitive(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.folder_is_sensitive(folder)
    and portal.can_see_folder(folder)
    and portal.current_unlock(folder) is not null
$$;

-- 8 ---------------------------------------------------------------------------
create function portal.current_unlock_until(p_folder uuid)
returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select u.unlocked_at + portal.sensitive_unlock_window()
  from public.sensitive_unlocks u
  join public.folders f on f.id = u.folder_id
  where u.id = portal.current_unlock(p_folder)
    and f.sensitive
    and (portal.is_member(f.ministry_id) or portal.is_super_admin())
$$;

-- Unlock and lock -------------------------------------------------------------
create function portal.grant_sensitive_unlock(p_profile uuid, p_session uuid, p_folder uuid, p_factor uuid)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  folder_ministry uuid;
  unlock_id uuid;
begin
  if p_profile is null or p_session is null or p_folder is null then
    raise exception 'person, session and folder are required' using errcode = '22023';
  end if;

  select f.ministry_id into folder_ministry
  from public.folders f
  where f.id = p_folder and f.sensitive;
  if folder_ministry is null then
    raise exception 'not a sensitive folder' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_profile
      and p.status = 'approved'
      and (
        p.church_role = 'super_admin'
        or exists (
          select 1 from public.ministry_members m
          where m.ministry_id = folder_ministry and m.profile_id = p.id
        )
      )
  ) then
    raise exception 'this person can''t open this folder' using errcode = '42501';
  end if;

  if not portal.sensitive_factor_ready(p_profile, p_factor) then
    return null;
  end if;

  insert into public.sensitive_unlocks (profile_id, session_id, folder_id)
  values (p_profile, p_session, p_folder)
  returning id into unlock_id;

  return unlock_id;
end
$$;

create function portal.lock_my_sensitive_folders()
returns void
language sql volatile security definer
set search_path = ''
as $$
  delete from public.sensitive_unlocks where profile_id = (select auth.uid())
$$;

create function portal.lock_my_session_sensitive_folders()
returns void
language sql volatile security definer
set search_path = ''
as $$
  delete from public.sensitive_unlocks
  where profile_id = (select auth.uid())
    and session_id = portal.current_session_id()
$$;

-- 6 ---------------------------------------------------------------------------
create function portal.set_folder_sensitive(p_folder uuid, p_on boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  target public.folders%rowtype;
  members jsonb;
begin
  if not portal.can_manage_sensitive() then
    raise exception 'only a super admin can change this' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'say whether the folder is sensitive' using errcode = '22023';
  end if;

  select * into target from public.folders where id = p_folder for update;
  if not found then
    raise exception 'no such folder' using errcode = '22023';
  end if;
  if p_on and target.visibility <> 'ministry' then
    raise exception 'only a ministry folder can be sensitive' using errcode = '22023';
  end if;

  if p_on and (
    exists (select 1 from public.files fi where fi.folder_id = p_folder and fi.post_id is not null)
    or exists (
      select 1 from public.ministry_plans mp
      join public.files fi on fi.id = mp.file_id
      where fi.folder_id = p_folder
    )
  ) then
    raise exception 'This folder holds attachments from Updates or a plan''s Word file. Move or remove them first.'
      using errcode = '23514';
  end if;

  update public.folders set sensitive = p_on where id = p_folder;

  select coalesce(jsonb_agg(m.profile_id order by m.profile_id), '[]'::jsonb) into members
  from public.ministry_members m
  join public.profiles p on p.id = m.profile_id
  where m.ministry_id = target.ministry_id and p.status = 'approved';

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values (
    (select auth.uid()),
    'folder.sensitive',
    'folder',
    p_folder,
    jsonb_build_object('on', p_on, 'members', members)
  );
end
$$;

-- 1: folder guard -------------------------------------------------------------
-- Runs as the caller (no security definer) so current_user tells API roles
-- apart; the service role, definer functions and migrations are trusted.
create function portal.guard_folder_sensitive()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    if new.sensitive then
      raise exception 'only a super admin can make a folder sensitive' using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.sensitive is distinct from old.sensitive then
      raise exception 'only a super admin can make a folder sensitive' using errcode = '42501';
    end if;
    if old.sensitive
       and (new.ministry_id is distinct from old.ministry_id
            or new.visibility is distinct from old.visibility) then
      raise exception 'a sensitive folder can''t move' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.sensitive and not portal.can_manage_sensitive() then
    raise exception 'only a super admin can delete a sensitive folder' using errcode = '42501';
  end if;
  return old;
end
$$;

create trigger guard_folder_sensitive
  before insert or update or delete on public.folders
  for each row execute function portal.guard_folder_sensitive();

-- 5: membership guard ---------------------------------------------------------
create function portal.guard_sensitive_membership()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (
       (tg_op <> 'INSERT' and portal.ministry_has_sensitive_folder(old.ministry_id))
       or (tg_op <> 'DELETE' and portal.ministry_has_sensitive_folder(new.ministry_id))
     )
     and not portal.can_manage_sensitive() then
    raise exception 'Only a super admin can change who''s on this ministry.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;

create trigger guard_sensitive_membership
  before insert or update or delete on public.ministry_members
  for each row execute function portal.guard_sensitive_membership();

-- 7: restrictive policies -----------------------------------------------------
create policy folders_sensitive_select on public.folders as restrictive
  for select to authenticated
  using (not sensitive or portal.can_see_folder(id));

create policy folders_sensitive_write on public.folders as restrictive
  for update to authenticated
  using (not sensitive or portal.can_see_folder(id));

create policy folders_sensitive_delete on public.folders as restrictive
  for delete to authenticated
  using (not sensitive or portal.can_see_folder(id));

create policy files_sensitive_insert on public.files as restrictive
  for insert to authenticated
  with check (
    not portal.folder_is_sensitive(folder_id)
    or (portal.can_open_sensitive(folder_id) and post_id is null)
  );

create policy files_sensitive_delete on public.files as restrictive
  for delete to authenticated
  using (not portal.folder_is_sensitive(folder_id) or portal.can_open_sensitive(folder_id));

create policy portal_files_sensitive_insert on storage.objects as restrictive
  for insert to authenticated
  with check (
    bucket_id <> 'portal-files'
    or not portal.folder_is_sensitive(portal.path_folder(name))
    or portal.can_open_sensitive(portal.path_folder(name))
  );

-- Privileges ------------------------------------------------------------------
revoke all on function
  portal.sensitive_unlock_window(),
  portal.current_session_id(),
  portal.folder_is_sensitive(uuid),
  portal.ministry_has_sensitive_folder(uuid),
  portal.current_unlock(uuid),
  portal.current_unlock_until(uuid),
  portal.can_open_sensitive(uuid),
  portal.can_manage_sensitive(),
  portal.sensitive_factor_ready(uuid, uuid),
  portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid),
  portal.lock_my_sensitive_folders(),
  portal.lock_my_session_sensitive_folders(),
  portal.set_folder_sensitive(uuid, boolean),
  portal.can_see_folder(uuid),
  portal.can_upload_to(uuid),
  portal.can_manage_folder(uuid),
  portal.mfa_satisfied(),
  portal.my_access()
from public, anon, authenticated, service_role;
revoke all on function
  portal.guard_folder_sensitive(),
  portal.guard_sensitive_membership(),
  portal.guard_ministry_plan()
from public, anon, authenticated, service_role;

grant execute on function
  portal.sensitive_unlock_window(),
  portal.current_session_id(),
  portal.folder_is_sensitive(uuid),
  portal.ministry_has_sensitive_folder(uuid),
  portal.current_unlock(uuid),
  portal.current_unlock_until(uuid),
  portal.can_open_sensitive(uuid),
  portal.can_manage_sensitive(),
  portal.lock_my_sensitive_folders(),
  portal.lock_my_session_sensitive_folders(),
  portal.set_folder_sensitive(uuid, boolean),
  portal.can_see_folder(uuid),
  portal.can_upload_to(uuid),
  portal.can_manage_folder(uuid),
  portal.mfa_satisfied(),
  portal.my_access()
to authenticated, service_role;
grant execute on function portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid) to service_role;
-- sensitive_factor_ready gets no grant: only grant_sensitive_unlock (definer) calls it.
