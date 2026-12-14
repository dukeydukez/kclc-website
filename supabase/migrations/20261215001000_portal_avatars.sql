-- KCLC staff portal (Phase 2): profile pictures.
--
-- 1. A private portal-avatars bucket: 2 MB, WebP and JPEG only. Each picture
--    lives at <profile_id>/<uuid>.(webp|jpg); portal.avatar_path_owner(name)
--    returns the profile id for a name that fits that rule, otherwise null.
-- 2. public.profiles.avatar_path, nullable. The API can't write it directly:
--    portal.guard_profile_update() now refuses any change to it from
--    authenticated or anon (42501). The guard runs as the caller, so the
--    security definer setters below (current_user is their owner) still can.
-- 3. portal.set_own_avatar(p_path): an approved person sets or clears their
--    own picture. portal.admin_set_avatar(p_profile, p_path): an admin at
--    aal2 sets or clears anyone's, audited as profile.avatar_set or
--    profile.avatar_removed through portal.log_admin_event (0900), which
--    stamps auth.uid() as the actor, only when the picture actually changes,
--    with {"from", "to"} paths in the detail. A non-null path must sit in the
--    owner's folder and exist in storage, otherwise 22023.
--    Nothing here deletes from storage.objects: hosted Supabase blocks SQL
--    deletes there (and one that got through would orphan the bytes). Both
--    setters return the path they replaced, or null, and the app removes it
--    through the Storage API. If that fails, the orphan listing catches it.
-- 4. Storage policies on portal-avatars:
--    * select: approved staff past the two-step gate, for pictures of
--      approved people (admins see every picture, so suspended people's
--      pictures are never served to other staff);
--    * insert: approved staff past the two-step gate and under the hourly
--      cap, into their own folder, or any folder for an admin at aal2;
--    * delete: the same terms without the cap, and never the picture a
--      profile currently uses (that goes through the setters, so an admin's
--      removal is always audited).
-- 5. portal.under_upload_cap() now counts portal-files and portal-avatars
--    together against portal.upload_hourly_cap().
-- 6. portal.avatar_orphan_paths(): names of avatar objects that no profile
--    uses and that are more than 3 hours old. service_role only. The
--    /api/portal/storage-sweep cron route removes them through the Storage
--    API (LAUNCH-CHECKLIST).

-- 1 ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portal-avatars', 'portal-avatars', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create function portal.avatar_path_owner(name text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select case
    when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
    then split_part(name, '/', 1)::uuid
  end
$$;

-- 2 ---------------------------------------------------------------------------
alter table public.profiles
  add column avatar_path text check (char_length(avatar_path) <= 200);

grant select (avatar_path) on public.profiles to authenticated;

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

-- 3 ---------------------------------------------------------------------------
-- Shared by both setters, which have already checked who may act. Checks the
-- path, swaps it in under a row lock and returns the path it replaced (null
-- when there was none). It deletes nothing.
create function portal.store_avatar_path(p_profile uuid, p_path text)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  previous text;
begin
  select p.avatar_path into previous
  from public.profiles p
  where p.id = p_profile
  for update;
  if not found then
    raise exception 'no such profile' using errcode = '22023';
  end if;

  if p_path is not null then
    if portal.avatar_path_owner(p_path) is distinct from p_profile then
      raise exception 'the picture must be in that person''s folder' using errcode = '22023';
    end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'portal-avatars' and o.name = p_path
    ) then
      raise exception 'the picture was not uploaded' using errcode = '22023';
    end if;
  end if;

  if previous is distinct from p_path then
    update public.profiles set avatar_path = p_path where id = p_profile;
  end if;
  return previous;
end
$$;

create function portal.set_own_avatar(p_path text)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not portal.is_approved() or not portal.mfa_satisfied() then
    raise exception 'only approved staff can set a profile picture' using errcode = '42501';
  end if;
  return portal.store_avatar_path(me, p_path);
end
$$;

create function portal.admin_set_avatar(p_profile uuid, p_path text)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  previous text;
begin
  if not (portal.is_admin() and portal.session_aal2()) then
    raise exception 'only an admin at aal2 can set someone''s profile picture' using errcode = '42501';
  end if;
  previous := portal.store_avatar_path(p_profile, p_path);
  if previous is distinct from p_path then
    perform portal.log_admin_event(
      case when p_path is null then 'profile.avatar_removed' else 'profile.avatar_set' end,
      'profile', p_profile, jsonb_build_object('from', previous, 'to', p_path));
  end if;
  return previous;
end
$$;

-- 4 ---------------------------------------------------------------------------
-- No update policy: objects are never overwritten (no upsert).
create policy portal_avatars_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'portal-avatars'
    and (select portal.is_approved())
    and (select portal.mfa_satisfied())
    and (
      portal.avatar_path_owner(name) = (select auth.uid())
      or (select portal.is_admin())
      or exists (
        select 1 from public.profiles p
        where p.id = portal.avatar_path_owner(name) and p.status = 'approved'
      )
    )
  );

create policy portal_avatars_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'portal-avatars'
    and (select portal.is_approved())
    and (select portal.mfa_satisfied())
    and (select portal.under_upload_cap())
    and (
      portal.avatar_path_owner(name) = (select auth.uid())
      or (portal.avatar_path_owner(name) is not null
          and (select portal.is_admin()) and (select portal.session_aal2()))
    )
  );

create policy portal_avatars_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'portal-avatars'
    and (select portal.is_approved())
    and (select portal.mfa_satisfied())
    and (
      portal.avatar_path_owner(name) = (select auth.uid())
      or (portal.avatar_path_owner(name) is not null
          and (select portal.is_admin()) and (select portal.session_aal2()))
    )
    and not exists (select 1 from public.profiles p where p.avatar_path = objects.name)
  );

-- 5 ---------------------------------------------------------------------------
create or replace function portal.under_upload_cap()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (
       select count(*)
       from storage.objects o
       where o.bucket_id in ('portal-files', 'portal-avatars')
         and o.owner_id = (select auth.uid())::text
         and o.created_at > now() - interval '1 hour'
     ) < portal.upload_hourly_cap()
$$;

-- 6 ---------------------------------------------------------------------------
create function portal.avatar_orphan_paths()
returns setof text
language sql stable security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'portal-avatars'
    and o.created_at < now() - interval '3 hours'
    and not exists (select 1 from public.profiles p where p.avatar_path = o.name)
  order by o.name
$$;

-- Privileges: revoke first, then grant only what callers need. The storage
-- policies run as the caller, so authenticated needs avatar_path_owner (and
-- already has is_approved, is_admin, session_aal2, mfa_satisfied and
-- under_upload_cap). store_avatar_path is internal to the two setters.
revoke all on function
  portal.avatar_path_owner(text),
  portal.store_avatar_path(uuid, text),
  portal.set_own_avatar(text),
  portal.admin_set_avatar(uuid, text),
  portal.avatar_orphan_paths(),
  portal.under_upload_cap()
from public, anon, authenticated;
grant execute on function
  portal.avatar_path_owner(text),
  portal.under_upload_cap()
to authenticated, service_role;
grant execute on function
  portal.set_own_avatar(text),
  portal.admin_set_avatar(uuid, text)
to authenticated;
grant execute on function portal.avatar_orphan_paths() to service_role;
