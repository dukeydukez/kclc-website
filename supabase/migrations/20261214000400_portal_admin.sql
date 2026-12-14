-- KCLC staff portal: admin tools support.
--
--   * portal.can_administer(): the server-side gate for every admin action:
--     is_admin() and mfa_satisfied(), so an approved admin who is either at
--     aal2 or has no two-step date yet / a date still in the future. Because
--     that admits aal1 during the notice period, ban, unban and two-step resets
--     (service-role work that bypasses RLS) also require portal.session_aal2().
--   * portal.log_admin_action(): audit rows for admin work the triggers can't
--     see (Supabase Auth bans, two-factor resets, approval and decline emails).
--     `authenticated` still has no INSERT on audit_log; this definer function is
--     the only way in, and it records auth.uid() as the actor.
--   * portal.session_aal2(): service-role actions also need the caller's own
--     session at aal2, even during their two-step notice period.
--   * A guard so no UPDATE leaves zero approved admins.
--   * Two-step date rules for API callers (portal.guard_mfa_date).
--   * Audit triggers for ministry membership changes and for
--     profiles.mfa_required_from (Task 2 deferred items).

create function portal.can_administer()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_admin() and portal.mfa_satisfied()
$$;

-- True when the caller's session is at aal2. Ban, unban and two-step resets
-- (service-role work) need this even inside an admin's two-step notice period.
create function portal.session_aal2()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

-- No single UPDATE may leave the church without an approved admin, whoever
-- runs it (API, service_role or a dashboard query). Locks every approved admin
-- row first, so two admins demoting each other at once can't both pass: the
-- second waits for the first, then sees its committed change. A deadlock
-- between them aborts one, which is also safe. Row deletes aren't covered.
create function portal.guard_last_admin()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.status = 'approved' and old.church_role = 'admin'
     and not (new.status = 'approved' and new.church_role = 'admin') then
    perform 1 from public.profiles p
      where p.status = 'approved' and p.church_role = 'admin'
      order by p.id
      for update;
    if not exists (
      select 1 from public.profiles p
      where p.id <> old.id and p.status = 'approved' and p.church_role = 'admin'
    ) then
      raise exception 'There must always be at least one approved admin.' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;

create trigger guard_last_admin
  before update of status, church_role on public.profiles
  for each row execute function portal.guard_last_admin();

-- Two-step dates for API callers (authenticated/anon). service_role and
-- migrations stay free, like portal.guard_profile_update. Runs as the caller
-- (no security definer) so current_user tells them apart.
--   * Nobody changes their own date.
--   * For a row that ends up admin or leadership, the date can't be null and
--     can't be later than the cap: greatest(old date, Toronto today + 7) when
--     the row was already admin or leadership, otherwise Toronto today + 7 (an
--     earlier date set while they were staff doesn't count).
--   * A promotion that doesn't touch the date gets the cap filled in when the
--     date is missing or later than the cap, so a date set far out while they
--     were staff can't follow them into the role.
create function portal.guard_mfa_date()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  soonest date := (now() at time zone 'America/Toronto')::date + 7;
  was_required boolean := old.church_role in ('admin', 'leadership');
  cap date;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.mfa_required_from is distinct from old.mfa_required_from and new.id = (select auth.uid()) then
    raise exception 'You can''t change your own two-step sign-in date.' using errcode = '42501';
  end if;

  if new.church_role not in ('admin', 'leadership') then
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

create trigger guard_mfa_date
  before update of mfa_required_from, church_role on public.profiles
  for each row execute function portal.guard_mfa_date();

create function portal.log_admin_action(p_action text, p_target uuid, p_detail jsonb)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  if not (portal.is_admin() and portal.mfa_satisfied()) then
    raise exception 'only an admin can write admin audit entries' using errcode = '42501';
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

-- Membership changes, whoever makes them.
create function portal.audit_ministry_member_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'ministry_member.added', 'profile', new.profile_id,
            jsonb_build_object('ministry_id', new.ministry_id, 'role', new.role));
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'ministry_member.removed', 'profile', old.profile_id,
            jsonb_build_object('ministry_id', old.ministry_id, 'role', old.role));
    return old;
  end if;

  if new.role is distinct from old.role then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'ministry_member.role', 'profile', new.profile_id,
            jsonb_build_object('ministry_id', new.ministry_id, 'from', old.role, 'to', new.role));
  end if;
  return new;
end
$$;

create trigger audit_ministry_member_change
  after insert or update or delete on public.ministry_members
  for each row execute function portal.audit_ministry_member_change();

-- Profile audit now covers the two-factor date as well as status and role.
create or replace function portal.audit_profile_change()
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

  if new.mfa_required_from is distinct from old.mfa_required_from then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'profile.mfa_required_from', 'profile', new.id,
            jsonb_build_object('from', old.mfa_required_from, 'to', new.mfa_required_from));
  end if;

  return new;
end
$$;

drop trigger audit_profile_change on public.profiles;
create trigger audit_profile_change
  after update of status, church_role, mfa_required_from on public.profiles
  for each row execute function portal.audit_profile_change();

-- Privileges: revoke first, then grant only what the app calls.
revoke all on function
  portal.can_administer(),
  portal.session_aal2(),
  portal.guard_last_admin(),
  portal.guard_mfa_date(),
  portal.log_admin_action(text, uuid, jsonb),
  portal.audit_ministry_member_change(),
  portal.audit_profile_change()
from public, anon, authenticated, service_role;
grant execute on function
  portal.can_administer(),
  portal.session_aal2(),
  portal.log_admin_action(text, uuid, jsonb)
to authenticated, service_role;
