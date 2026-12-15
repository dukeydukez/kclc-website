-- "Online now": admins see which staff have the portal open, via Supabase
-- Realtime Presence on the private topic portal:online.
--
-- Everyone approved can announce (presence write) and can read broadcast, which
-- Realtime needs before it lets a socket join; nobody can send broadcast. Only
-- admins who satisfy MFA can read presence, so staff never receive the roster.
-- show_online lets each person opt out; only the owner can change it.

alter table public.profiles
  add column show_online boolean not null default true;

grant select (show_online) on public.profiles to authenticated;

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

  -- Owner only, never an admin: showing as online is the person's own choice.
  if new.show_online is distinct from old.show_online
     and new.id is distinct from (select auth.uid()) then
    raise exception 'only you can change whether you show as online' using errcode = '42501';
  end if;

  if new.status = 'approved' and old.status is distinct from 'approved' then
    new.approved_by := (select auth.uid());
    new.approved_at := now();
  end if;

  return new;
end
$$;

create policy portal_online_broadcast_read on realtime.messages
  for select to authenticated
  using (
    (select realtime.topic()) = 'portal:online'
    and realtime.messages.extension = 'broadcast'
    and portal.is_approved()
    and portal.mfa_satisfied()
  );

create policy portal_online_presence_write on realtime.messages
  for insert to authenticated
  with check (
    (select realtime.topic()) = 'portal:online'
    and realtime.messages.extension = 'presence'
    and portal.is_approved()
    and portal.mfa_satisfied()
  );

create policy portal_online_presence_read on realtime.messages
  for select to authenticated
  using (
    (select realtime.topic()) = 'portal:online'
    and realtime.messages.extension = 'presence'
    and portal.is_approved()
    and portal.mfa_satisfied()
    and portal.can_administer()
  );
