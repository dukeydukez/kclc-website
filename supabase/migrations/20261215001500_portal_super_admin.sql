-- KCLC staff portal (Phase 2): super admin and content admin, part 2 of 2.
-- Part 1 (20261215001450) added the 'super_admin' church_role value.
--
-- Decision (Dwayne, December 14, 2026):
--   * Super admin: everything an admin can do, plus all people management:
--     approve and decline sign-ups, change anyone's church role (granting
--     admin or super admin included), suspend, reinstate and offboard, two-step
--     dates and resets, the audit log, and the weekly digest controls.
--   * Admin (content admin): folders, ministries (and who is in them), key
--     dates, files anywhere, event approval, pinning and editing any post.
--     Everything they had before except people management.
--
-- What changes here
--   1. portal.is_super_admin(): approved super_admin. portal.is_admin() is
--      now true for admin and super_admin (content powers) and
--      portal.is_leadership() for super_admin, admin and leadership.
--      portal.can_manage_people() is is_super_admin() and mfa_satisfied(),
--      the people-management twin of can_administer().
--   2. Two-step sign-in covers super_admin exactly as admin: mfa_satisfied(),
--      guard_mfa_date() and the profiles_privileged_mfa_date check.
--   3. guard_profile_update(): status, church_role, the two-step date and the
--      approval stamps need is_super_admin() (was is_admin()). The
--      profiles_update_admin policy (anyone's row) is super admin only.
--   4. guard_last_admin(): no UPDATE may leave zero approved super admins
--      (23514). Admins are no longer counted: a super admin always remains.
--   5. Super admin only: audit_log reads, log_admin_action (bans, two-step
--      resets, approval and decline emails), offboard_person,
--      admin_profile_facts, revoke_calendar_feed, and the digest.manual_send
--      entry in log_admin_event (ministry and picture entries stay admin).
--      People data too: profiles_select shows profiles that aren't approved
--      (pending, declined, suspended) only to super admins, and
--      portal.profile_contact gives every field only to super admins. A
--      content admin now reads exactly what staff read: approved people,
--      their own row, and contact fields people opted into the directory.
--      directory_contacts calls profile_contact, so it follows. Event approval
--      emails are unaffected: the owner's address comes from the service
--      client (calendar/owner-contact.ts) or event_owner_contact (leadership).
--   6. Bootstrap: the earliest-created approved admin (by created_at, then
--      id) becomes super_admin. Everyone else keeps their role. With no
--      approved admin it changes nothing. audit_profile_change records it with
--      no actor.

-- 1 ---------------------------------------------------------------------------
create function portal.is_super_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'approved'
      and p.church_role = 'super_admin'
  )
$$;

create or replace function portal.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'approved'
      and p.church_role in ('super_admin', 'admin')
  )
$$;

create or replace function portal.is_leadership()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'approved'
      and p.church_role in ('super_admin', 'admin', 'leadership')
  )
$$;

create function portal.can_manage_people()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_super_admin() and portal.mfa_satisfied()
$$;

-- 2 ---------------------------------------------------------------------------
create or replace function portal.mfa_satisfied()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    or not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.status = 'approved'
        and p.church_role in ('super_admin', 'admin', 'leadership')
        and coalesce(p.mfa_required_from, '-infinity'::date)
            <= (now() at time zone 'America/Toronto')::date
    )
$$;

alter table public.profiles drop constraint profiles_privileged_mfa_date;
alter table public.profiles
  add constraint profiles_privileged_mfa_date
  check (church_role not in ('super_admin', 'admin', 'leadership') or mfa_required_from is not null);

-- The 0400 rules, with super_admin counted alongside admin and leadership.
create or replace function portal.guard_mfa_date()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  soonest date := (now() at time zone 'America/Toronto')::date + 7;
  was_required boolean := old.church_role in ('super_admin', 'admin', 'leadership');
  cap date;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.mfa_required_from is distinct from old.mfa_required_from and new.id = (select auth.uid()) then
    raise exception 'You can''t change your own two-step sign-in date.' using errcode = '42501';
  end if;

  if new.church_role not in ('super_admin', 'admin', 'leadership') then
    return new;
  end if;

  cap := case when was_required then greatest(old.mfa_required_from, soonest) else soonest end;

  if new.mfa_required_from is not distinct from old.mfa_required_from then
    if not was_required and (new.mfa_required_from is null or new.mfa_required_from > cap) then
      new.mfa_required_from := cap;
    end if;
    return new;
  end if;

  if new.mfa_required_from is null or new.mfa_required_from > cap then
    raise exception 'Two-step sign-in dates can only be brought forward for admin and leadership.'
      using errcode = '22023';
  end if;
  return new;
end
$$;

-- 3 ---------------------------------------------------------------------------
-- The 1000 version, with people fields needing a super admin.
create or replace function portal.guard_profile_update()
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

  -- Set only through portal.set_own_avatar and portal.admin_set_avatar.
  if new.avatar_path is distinct from old.avatar_path then
    raise exception 'a profile picture is set through the picture functions' using errcode = '42501';
  end if;

  if (new.status is distinct from old.status
      or new.church_role is distinct from old.church_role
      or new.mfa_required_from is distinct from old.mfa_required_from
      or new.approved_by is distinct from old.approved_by
      or new.approved_at is distinct from old.approved_at)
     and not portal.is_super_admin() then
    raise exception 'only a super admin can change status, roles or two-factor settings'
      using errcode = '42501';
  end if;

  if new.status = 'approved' and old.status is distinct from 'approved' then
    new.approved_by := (select auth.uid());
    new.approved_at := now();
  end if;

  return new;
end
$$;

drop policy profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select portal.is_super_admin()))
  with check ((select portal.is_super_admin()));

-- 4 ---------------------------------------------------------------------------
-- Same locking as 0400: every approved super admin row is locked first, so two
-- super admins demoting each other at once can't both pass.
create or replace function portal.guard_last_admin()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.status = 'approved' and old.church_role = 'super_admin'
     and not (new.status = 'approved' and new.church_role = 'super_admin') then
    perform 1 from public.profiles p
      where p.status = 'approved' and p.church_role = 'super_admin'
      order by p.id
      for update;
    if not exists (
      select 1 from public.profiles p
      where p.id <> old.id and p.status = 'approved' and p.church_role = 'super_admin'
    ) then
      raise exception 'There must always be at least one approved super admin.' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;

-- 5 ---------------------------------------------------------------------------
drop policy audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log
  for select to authenticated
  using ((select portal.is_super_admin()));

create or replace function portal.log_admin_action(p_action text, p_target uuid, p_detail jsonb)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  if not portal.can_manage_people() then
    raise exception 'only a super admin can write people audit entries' using errcode = '42501';
  end if;
  if p_action is null or p_action not in (
    'auth.ban', 'auth.unban', 'auth.mfa_reset', 'email.approved', 'email.declined'
  ) then
    raise exception 'unknown admin action' using errcode = '22023';
  end if;
  if p_target is null then
    raise exception 'admin action needs a target' using errcode = '22023';
  end if;
  if p_detail is not null and (jsonb_typeof(p_detail) <> 'object' or pg_column_size(p_detail) > 4096) then
    raise exception 'admin action detail must be a small object' using errcode = '22023';
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), p_action, 'profile', p_target, coalesce(p_detail, '{}'::jsonb))
  returning id into new_id;
  return new_id;
end
$$;

-- The 1100 version; digest.manual_send now needs a super admin.
create or replace function portal.log_admin_event(p_action text, p_target_type text, p_target_id uuid, p_detail jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'only an admin at aal2 can write admin audit entries' using errcode = '42501';
  end if;

  if p_action = 'digest.manual_send' then
    if not portal.can_manage_people() then
      raise exception 'only a super admin can send the digest' using errcode = '42501';
    end if;
    if p_target_type is distinct from 'digest' or p_target_id is not null then
      raise exception 'digest.manual_send takes the digest as its target, with no id' using errcode = '22023';
    end if;
  elsif p_action in ('ministry.rename', 'ministry.archive') then
    if p_target_type is distinct from 'ministry'
      or p_target_id is null
      or not exists (select 1 from public.ministries m where m.id = p_target_id) then
      raise exception '% takes an existing ministry as its target', p_action using errcode = '22023';
    end if;
  elsif p_action in ('profile.avatar_set', 'profile.avatar_removed') then
    if p_target_type is distinct from 'profile'
      or p_target_id is null
      or not exists (select 1 from public.profiles p where p.id = p_target_id) then
      raise exception '% takes an existing profile as its target', p_action using errcode = '22023';
    end if;
  else
    raise exception 'unknown admin event' using errcode = '22023';
  end if;

  if p_detail is not null and (jsonb_typeof(p_detail) <> 'object' or pg_column_size(p_detail) > 4096) then
    raise exception 'admin event detail must be a small object' using errcode = '22023';
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), p_action, p_target_type, p_target_id, coalesce(p_detail, '{}'::jsonb));
end
$$;

create or replace function portal.admin_profile_facts(p_profile uuid default null)
returns table (
  id uuid,
  requested_ministries text[],
  email_confirmed boolean,
  mfa_required_from date,
  approved_at timestamptz,
  created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.requested_ministries, p.email_confirmed, p.mfa_required_from, p.approved_at, p.created_at
  from public.profiles p
  where portal.can_manage_people()
    and (p_profile is null or p.id = p_profile)
$$;

create or replace function portal.revoke_calendar_feed(p_profile uuid)
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  if not portal.can_manage_people() then
    raise exception 'only a super admin can revoke a calendar feed' using errcode = '42501';
  end if;

  delete from public.calendar_feeds where profile_id = p_profile;
  get diagnostics removed = row_count;

  if removed > 0 then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values ((select auth.uid()), 'calendar_feed.revoke', 'profile', p_profile, '{}'::jsonb);
  end if;
  return removed > 0;
end
$$;

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or ((select portal.is_approved()) and status = 'approved')
    or (select portal.is_super_admin())
  );

-- The 0100 version; the every-field exception is the super admin's now.
create or replace function portal.profile_contact(p_profile uuid)
returns table (email text, phone text)
language sql stable security definer
set search_path = ''
as $$
  with caller as (
    select (select auth.uid()) as id,
           portal.is_super_admin() as super_admin
  )
  select
    case when p.directory_show_email or p.id = c.id or c.super_admin then p.email end,
    case when p.directory_show_phone or p.id = c.id or c.super_admin then p.phone end
  from public.profiles p, caller c
  where p.id = p_profile
    and portal.is_approved()
    and portal.mfa_satisfied()
    and (p.status = 'approved' or p.id = c.id or c.super_admin)
$$;

-- The 1300 version; only the first check changes (can_manage_people). The app
-- still matches 'pending applicants cannot be offboarded' exactly.
create or replace function portal.offboard_person(p_profile uuid, p_successor uuid default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  toronto_today date := (now() at time zone 'America/Toronto')::date;
  was_status public.account_status;
  saved_claims text;
  saved_sub text;
  successor_leadership boolean := false;
  successor_ministries uuid[] := '{}';
  removed jsonb;
  lead_of uuid[];
  leaderless jsonb;
  reassigned jsonb;
  unowned jsonb;
  detail jsonb;
begin
  if not (portal.can_manage_people() and portal.session_aal2()) then
    raise exception 'only a super admin with two-step sign-in can offboard someone' using errcode = '42501';
  end if;
  if p_profile is null then
    raise exception 'say who to offboard' using errcode = '22023';
  end if;
  if p_profile = caller then
    raise exception 'you can''t offboard yourself' using errcode = '42501';
  end if;

  select p.status into was_status from public.profiles p where p.id = p_profile for update;
  if not found then
    raise exception 'no such person' using errcode = '22023';
  end if;
  if was_status = 'pending' then
    raise exception 'pending applicants cannot be offboarded' using errcode = '42501';
  end if;

  -- Successor eligibility, read through the Phase 1 helpers as the successor.
  -- The helpers read auth.uid() from the request claims, so swap them for the
  -- successor, ask, and put the caller's back before anything is written. If
  -- the swap doesn't read back as the successor, they stay ineligible. The
  -- caller's claims go back on every path, errors included.
  if p_successor is not null and p_successor <> p_profile then
    saved_claims := current_setting('request.jwt.claims', true);
    saved_sub := current_setting('request.jwt.claim.sub', true);
    begin
      perform set_config('request.jwt.claims',
                         jsonb_build_object('sub', p_successor, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', '', true);

      -- Mismatch branch: if auth.uid() doesn't read back as the successor,
      -- nothing is read, successor_leadership stays false and
      -- successor_ministries stays empty, so the handover fails closed (no
      -- successor eligibility, nothing handed to them). It has no test on purpose:
      -- auth.uid() reads the claims set two lines up, so reaching this branch
      -- would mean breaking the auth stub itself, which would test the stub,
      -- not this function.
      if (select auth.uid()) is not distinct from p_successor then
        successor_leadership := portal.is_leadership();
        select coalesce(array_agg(m.id), '{}') into successor_ministries
        from public.ministries m
        where portal.is_member(m.id);
      end if;
    exception when others then
      perform set_config('request.jwt.claims', coalesce(saved_claims, ''), true);
      perform set_config('request.jwt.claim.sub', coalesce(saved_sub, ''), true);
      raise;
    end;
    perform set_config('request.jwt.claims', coalesce(saved_claims, ''), true);
    perform set_config('request.jwt.claim.sub', coalesce(saved_sub, ''), true);
  end if;

  -- 1
  if was_status <> 'suspended' then
    update public.profiles set status = 'suspended' where id = p_profile;
  end if;

  -- 2
  with gone as (
    delete from public.ministry_members mm
    where mm.profile_id = p_profile
    returning mm.ministry_id, mm.role
  )
  select coalesce(jsonb_agg(jsonb_build_object('ministry_id', g.ministry_id, 'role', g.role)
                            order by g.ministry_id), '[]'::jsonb),
         coalesce(array_agg(g.ministry_id) filter (where g.role = 'lead'), '{}')
    into removed, lead_of
  from gone g;

  select coalesce(jsonb_agg(to_jsonb(x.id) order by x.id), '[]'::jsonb) into leaderless
  from unnest(lead_of) as x (id)
  where not exists (
    select 1
    from public.ministry_members mm
    join public.profiles p on p.id = mm.profile_id
    where mm.ministry_id = x.id and mm.role = 'lead' and p.status = 'approved'
  );

  -- 3
  with moved as (
    update public.events e
       set owner_id = case
             when successor_leadership or e.ministry_id = any (successor_ministries) then p_successor
           end
     where e.owner_id = p_profile
       and (e.starts_at > now()
            or (e.recurrence <> 'none'
                and (e.recurrence_until is null or e.recurrence_until >= toronto_today)))
    returning e.id, e.owner_id
  )
  select coalesce(jsonb_agg(to_jsonb(m.id) order by m.id) filter (where m.owner_id is not null), '[]'::jsonb),
         coalesce(jsonb_agg(to_jsonb(m.id) order by m.id) filter (where m.owner_id is null), '[]'::jsonb)
    into reassigned, unowned
  from moved m;

  -- 4
  detail := jsonb_build_object(
    'successor', case when jsonb_array_length(reassigned) > 0 then p_successor end,
    'memberships_removed', removed,
    'ministries_without_lead', leaderless,
    'events_reassigned', reassigned,
    'events_unowned', unowned,
    'already_suspended', was_status = 'suspended'
  );

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values (caller, 'profile.offboard', 'profile', p_profile, detail);

  -- 5
  return detail;
end
$$;

-- 6 ---------------------------------------------------------------------------
update public.profiles
   set church_role = 'super_admin'
 where id = (
   select p.id from public.profiles p
   where p.status = 'approved' and p.church_role = 'admin'
   order by p.created_at, p.id
   limit 1
 );

-- Privileges: revoke first, then grant only what callers need. Replaced
-- functions keep their grants; they're restated so access doesn't rest on that.
revoke all on function
  portal.is_super_admin(),
  portal.can_manage_people(),
  portal.is_admin(),
  portal.is_leadership(),
  portal.mfa_satisfied(),
  portal.log_admin_action(text, uuid, jsonb),
  portal.log_admin_event(text, text, uuid, jsonb),
  portal.admin_profile_facts(uuid),
  portal.revoke_calendar_feed(uuid),
  portal.offboard_person(uuid, uuid),
  portal.profile_contact(uuid),
  portal.guard_mfa_date(),
  portal.guard_profile_update(),
  portal.guard_last_admin()
from public, anon, authenticated, service_role;
grant execute on function
  portal.is_super_admin(),
  portal.can_manage_people(),
  portal.is_admin(),
  portal.is_leadership(),
  portal.mfa_satisfied(),
  portal.log_admin_action(text, uuid, jsonb),
  portal.admin_profile_facts(uuid),
  portal.revoke_calendar_feed(uuid),
  portal.offboard_person(uuid, uuid),
  portal.profile_contact(uuid)
to authenticated, service_role;
-- As in 20261215000900: the audit writer is for signed-in admins only.
grant execute on function portal.log_admin_event(text, text, uuid, jsonb) to authenticated;
