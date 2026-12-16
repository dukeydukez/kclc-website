-- KCLC staff portal: sensitive folders, part 2 of 3 (the access record, which
-- is also the key; storage tickets; the code attempt limit). Spec:
-- docs/superpowers/specs/2026-12-16-sensitive-folders-design.md. Part 1 is
-- 20261225000100 (flag, unlocks, visibility, membership guard).
--
-- 1. public.sensitive_access_kind and public.sensitive_access_log: who did
--    what, when, with the person's, folder's and file's names snapshotted so a
--    row still reads after a delete. unlock_id has no foreign key (unlock rows
--    are pruned after a day). RLS on. authenticated gets select only, and the
--    policies narrow that to super admins at aal2 (portal.can_manage_sensitive());
--    nobody writes through the API. service_role gets select and delete (the
--    retention job in part 3). A partial unique index keeps one folder_open
--    per person, folder and unlock.
-- 2. Checks used by the policies (stable, definer):
--      opened_in_unlock(folder)  a folder_open row by the caller in their
--                                current unlock of that folder.
--      has_read_ticket(path)     the storage select policy's ticket: a row by
--                                the caller for that exact path in the current
--                                unlock of its folder, no older than 2 minutes,
--                                that is an upload or delete while no files
--                                row has the path. Storage runs the select
--                                policy when it signs a link, reads object info
--                                and removes, so deleteFile (row first, then
--                                object) and abandonUpload both need select to
--                                pass once the row is gone (preflight F1). A
--                                view or download ticket no longer passes
--                                (security review M2): a member's own JWT can
--                                never sign a link to a sensitive file, so no
--                                link outlives the 60 seconds the app asks for.
--      has_file_ticket(path)     a view or download row by the caller for that
--                                exact path in the current unlock, no older
--                                than 2 minutes. The server checks it as the
--                                caller before it signs a 60-second link with
--                                the service role (files/sensitive-sign.ts).
--      has_delete_ticket(path)   the same shape for a delete, or an upload
--                                while no files row has the path (the
--                                uploader's abandonUpload).
-- 3. Writes, all volatile definer RPCs (preflight F8):
--      log_sensitive_access(kind, folder, file, path)  42501 unless
--        can_open_sensitive(folder). Stamps unlock_id = current_unlock(folder).
--        Takes the caller's advisory lock, then refuses (54000) a view,
--        download, upload or delete row past 200 in this unlock (security
--        review M3), so nobody can bury the record.
--        folder_open: one per unlock (on conflict do nothing). view, download,
--        delete: the file must be a files row in that folder (22023) and the
--        path comes from that row, never the caller; delete also needs
--        can_manage_folder (42501). upload: path_folder(path) must be the
--        folder (which also checks the <folder_id>/<name> shape), at most
--        1,100 characters (22023), and no files
--        row may have the path (22023); an object already at that path must
--        be the caller's (owner_id), else 42501, so nobody can mint a ticket
--        for another member's pending upload. Any other kind: 22023.
--      begin_sensitive_unlock_attempt(folder) returns boolean  42501 unless
--        the folder is sensitive and the caller can see it. Takes
--        pg_advisory_xact_lock on the caller, then one insert of an
--        unlock_attempt row guarded by fewer than 5 attempts in the last 15
--        minutes (any folder) that didn't end in an unlock. An attempt ended in
--        an unlock when an unlock row by the same person for the same folder
--        follows it within 2 minutes. Wrong codes, refusals and attempts still
--        pending count. Returns whether the row went in. The lock makes
--        two racing calls run one after the other, so they can't both slip in
--        at four. PGlite holds one session, so the race is checked by source
--        in tests; a real concurrent test is owed in the Task 10 security
--        review or on staging.
--      record_sensitive_unlock_failure(folder)  same checks; unlock_failed,
--        written only against the caller's own attempt on that folder in the
--        last 2 minutes that has no unlock, unlock_failed or unlock_refused
--        after it. A direct call without one writes nothing.
-- 4. Recreated from 20261225000100, same signatures (create or replace keeps
--    their grants):
--      grant_sensitive_unlock     also writes an unlock row; when the factor
--                                 check fails (part 1, H1) it writes an
--                                 unlock_refused row and returns null.
--      lock_my_sensitive_folders  also writes one lock row per unlock it ended
--                                 (live ones; expired rows are just cleared).
--      lock_my_session_sensitive_folders  the same, for this session only
--                                 (sign-out).
-- 4b. portal.sensitive_actor_emails(ids): the sign-in email (auth.users) of
--    each id that appears in the record, for super admins at aal2 only, so a
--    renamed profile can't pass as someone else on the record page.
-- 5. Restrictive policies: files_sensitive_select (the folder must be open in
--    this unlock), portal_files_sensitive_select (read ticket) and
--    portal_files_sensitive_delete (delete ticket). With part 1 that makes
--    eleven policies matching '%sensitive%'.
--
-- No error message carries a folder or file name.
-- Errors: refusals 42501, bad arguments 22023.
-- Privileges: revoke first, then grant explicitly.

-- 1 ---------------------------------------------------------------------------
create type public.sensitive_access_kind as enum (
  'unlock_attempt', 'unlock_failed', 'unlock', 'folder_open', 'view', 'download', 'upload', 'delete', 'lock',
  'unlock_refused'
);

create table public.sensitive_access_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text not null,
  kind public.sensitive_access_kind not null,
  unlock_id uuid,
  folder_id uuid references public.folders (id) on delete set null,
  folder_name text not null,
  file_id uuid references public.files (id) on delete set null,
  file_name text,
  storage_path text
);

create index sensitive_access_log_actor_idx on public.sensitive_access_log (actor_id, kind, at desc);
create index sensitive_access_log_folder_idx on public.sensitive_access_log (folder_id, at desc);
create index sensitive_access_log_path_idx on public.sensitive_access_log (storage_path, at desc);
create unique index sensitive_access_log_one_open
  on public.sensitive_access_log (actor_id, folder_id, unlock_id) where kind = 'folder_open';

alter table public.sensitive_access_log enable row level security;
revoke all on public.sensitive_access_log from public, anon, authenticated, service_role;
grant select on public.sensitive_access_log to authenticated;
grant select, delete on public.sensitive_access_log to service_role;

create policy sensitive_access_log_mfa_gate on public.sensitive_access_log as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

create policy sensitive_access_log_select on public.sensitive_access_log
  for select to authenticated
  using ((select portal.can_manage_sensitive()));

-- 2 ---------------------------------------------------------------------------
create function portal.opened_in_unlock(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sensitive_access_log l
    where l.actor_id = (select auth.uid())
      and l.folder_id = folder
      and l.kind = 'folder_open'
      and l.unlock_id = portal.current_unlock(folder)
  )
$$;

create function portal.has_read_ticket(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sensitive_access_log l
    where l.actor_id = (select auth.uid())
      and l.storage_path = path
      and l.unlock_id = portal.current_unlock(portal.path_folder(path))
      and l.at >= now() - interval '2 minutes'
      and l.kind in ('upload', 'delete')
      and not exists (select 1 from public.files fi where fi.storage_path = path)
  )
$$;

create function portal.has_file_ticket(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sensitive_access_log l
    where l.actor_id = (select auth.uid())
      and l.storage_path = path
      and l.unlock_id = portal.current_unlock(portal.path_folder(path))
      and l.at >= now() - interval '2 minutes'
      and l.kind in ('view', 'download')
  )
$$;

create function portal.has_delete_ticket(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sensitive_access_log l
    where l.actor_id = (select auth.uid())
      and l.storage_path = path
      and l.unlock_id = portal.current_unlock(portal.path_folder(path))
      and l.at >= now() - interval '2 minutes'
      and (
        l.kind = 'delete'
        or (
          l.kind = 'upload'
          and not exists (select 1 from public.files fi where fi.storage_path = path)
        )
      )
  )
$$;

-- 3 ---------------------------------------------------------------------------
create function portal.log_sensitive_access(
  p_kind public.sensitive_access_kind,
  p_folder uuid,
  p_file uuid default null,
  p_path text default null
)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v_unlock uuid;
  v_file uuid;
  v_file_name text;
  v_path text;
begin
  if not portal.can_open_sensitive(p_folder) then
    raise exception 'this folder is locked' using errcode = '42501';
  end if;
  v_unlock := portal.current_unlock(p_folder);

  if p_kind <> 'folder_open' then
    perform pg_advisory_xact_lock(hashtext('sensitive-record:' || me::text));
    if (
      select count(*) from public.sensitive_access_log l
      where l.actor_id = me
        and l.unlock_id = v_unlock
        and l.kind in ('view', 'download', 'upload', 'delete')
    ) >= 200 then
      raise exception 'too many records in this unlock' using errcode = '54000';
    end if;
  end if;

  if p_kind = 'folder_open' then
    null;
  elsif p_kind in ('view', 'download', 'delete') then
    select fi.id, fi.name, fi.storage_path into v_file, v_file_name, v_path
    from public.files fi
    where fi.id = p_file and fi.folder_id = p_folder;
    if v_file is null then
      raise exception 'no such file in this folder' using errcode = '22023';
    end if;
    if p_kind = 'delete' and not portal.can_manage_folder(p_folder) then
      raise exception 'you can''t delete files here' using errcode = '42501';
    end if;
  elsif p_kind = 'upload' then
    if p_path is null or char_length(p_path) > 1100
       or portal.path_folder(p_path) is distinct from p_folder then
      raise exception 'the upload path isn''t in this folder' using errcode = '22023';
    end if;
    if exists (select 1 from public.files fi where fi.storage_path = p_path) then
      raise exception 'that upload is already finished' using errcode = '22023';
    end if;
    -- Only the uploader can hold a ticket for an object already sent.
    if exists (
      select 1 from storage.objects o
      where o.bucket_id = 'portal-files'
        and o.name = p_path
        and o.owner_id is distinct from me::text
    ) then
      raise exception 'that upload isn''t yours' using errcode = '42501';
    end if;
    v_path := p_path;
    v_file_name := split_part(p_path, '/', 2);
  else
    raise exception 'that kind can''t be recorded here' using errcode = '22023';
  end if;

  insert into public.sensitive_access_log
    (actor_id, actor_name, kind, unlock_id, folder_id, folder_name, file_id, file_name, storage_path)
  select me, p.full_name, p_kind, v_unlock, f.id, f.name, v_file, v_file_name, v_path
  from public.profiles p, public.folders f
  where p.id = me and f.id = p_folder
  on conflict (actor_id, folder_id, unlock_id) where kind = 'folder_open' do nothing;
end
$$;

create function portal.begin_sensitive_unlock_attempt(p_folder uuid)
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  inserted integer;
begin
  if me is null or not (portal.folder_is_sensitive(p_folder) and portal.can_see_folder(p_folder)) then
    raise exception 'this person can''t open this folder' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('sensitive-unlock:' || me::text));

  insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name)
  select me, p.full_name, 'unlock_attempt', portal.current_unlock(p_folder), f.id, f.name
  from public.profiles p, public.folders f
  where p.id = me and f.id = p_folder
    and (
      select count(*) from public.sensitive_access_log l
      where l.actor_id = me
        and l.kind = 'unlock_attempt'
        and l.at >= now() - interval '15 minutes'
        and not exists (
          select 1 from public.sensitive_access_log s
          where s.actor_id = me
            and s.kind = 'unlock'
            and s.folder_id = l.folder_id
            and s.at >= l.at
            and s.at < l.at + interval '2 minutes'
        )
    ) < 5;
  get diagnostics inserted = row_count;
  return inserted > 0;
end
$$;

create function portal.record_sensitive_unlock_failure(p_folder uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not (portal.folder_is_sensitive(p_folder) and portal.can_see_folder(p_folder)) then
    raise exception 'this person can''t open this folder' using errcode = '42501';
  end if;

  -- Only against this person's own attempt on this folder that has no outcome yet.
  insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name)
  select me, p.full_name, 'unlock_failed', portal.current_unlock(p_folder), f.id, f.name
  from public.profiles p, public.folders f
  where p.id = me and f.id = p_folder
    and exists (
      select 1 from public.sensitive_access_log a
      where a.actor_id = me
        and a.folder_id = p_folder
        and a.kind = 'unlock_attempt'
        and a.at >= now() - interval '2 minutes'
        and not exists (
          select 1 from public.sensitive_access_log o
          where o.actor_id = me
            and o.folder_id = p_folder
            and o.kind in ('unlock', 'unlock_failed', 'unlock_refused')
            and (o.at > a.at or (o.at = a.at and o.id > a.id))
        )
    );
end
$$;

-- 4 ---------------------------------------------------------------------------
create or replace function portal.grant_sensitive_unlock(p_profile uuid, p_session uuid, p_folder uuid, p_factor uuid)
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

  -- H1: refused, and recorded, unless this is the person's one settled TOTP factor.
  if not portal.sensitive_factor_ready(p_profile, p_factor) then
    insert into public.sensitive_access_log (actor_id, actor_name, kind, folder_id, folder_name)
    select p.id, p.full_name, 'unlock_refused', f.id, f.name
    from public.profiles p, public.folders f
    where p.id = p_profile and f.id = p_folder;
    return null;
  end if;

  insert into public.sensitive_unlocks (profile_id, session_id, folder_id)
  values (p_profile, p_session, p_folder)
  returning id into unlock_id;

  insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name)
  select p.id, p.full_name, 'unlock', unlock_id, f.id, f.name
  from public.profiles p, public.folders f
  where p.id = p_profile and f.id = p_folder;

  return unlock_id;
end
$$;

create or replace function portal.lock_my_sensitive_folders()
returns void
language sql volatile security definer
set search_path = ''
as $$
  with ended as (
    delete from public.sensitive_unlocks u
    where u.profile_id = (select auth.uid())
    returning u.id, u.folder_id, u.unlocked_at
  )
  insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name)
  select p.id, p.full_name, 'lock'::public.sensitive_access_kind, e.id, f.id, f.name
  from ended e
  join public.folders f on f.id = e.folder_id
  join public.profiles p on p.id = (select auth.uid())
  where e.unlocked_at >= now() - portal.sensitive_unlock_window()
$$;

create or replace function portal.lock_my_session_sensitive_folders()
returns void
language sql volatile security definer
set search_path = ''
as $$
  with ended as (
    delete from public.sensitive_unlocks u
    where u.profile_id = (select auth.uid())
      and u.session_id = portal.current_session_id()
    returning u.id, u.folder_id, u.unlocked_at
  )
  insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name)
  select p.id, p.full_name, 'lock'::public.sensitive_access_kind, e.id, f.id, f.name
  from ended e
  join public.folders f on f.id = e.folder_id
  join public.profiles p on p.id = (select auth.uid())
  where e.unlocked_at >= now() - portal.sensitive_unlock_window()
$$;

-- 4b --------------------------------------------------------------------------
create function portal.sensitive_actor_emails(p_actors uuid[])
returns table (id uuid, email text)
language sql stable security definer
set search_path = ''
as $$
  select u.id, u.email::text
  from auth.users u
  where portal.can_manage_sensitive()
    and u.id = any (p_actors)
    and exists (select 1 from public.sensitive_access_log l where l.actor_id = u.id)
$$;

-- 5 ---------------------------------------------------------------------------
create policy files_sensitive_select on public.files as restrictive
  for select to authenticated
  using (
    not portal.folder_is_sensitive(folder_id)
    or (portal.can_open_sensitive(folder_id) and portal.opened_in_unlock(folder_id))
  );

create policy portal_files_sensitive_select on storage.objects as restrictive
  for select to authenticated
  using (
    bucket_id <> 'portal-files'
    or not portal.folder_is_sensitive(portal.path_folder(name))
    or (portal.can_open_sensitive(portal.path_folder(name)) and portal.has_read_ticket(name))
  );

create policy portal_files_sensitive_delete on storage.objects as restrictive
  for delete to authenticated
  using (
    bucket_id <> 'portal-files'
    or not portal.folder_is_sensitive(portal.path_folder(name))
    or (portal.can_open_sensitive(portal.path_folder(name)) and portal.has_delete_ticket(name))
  );

-- Privileges ------------------------------------------------------------------
revoke all on function
  portal.opened_in_unlock(uuid),
  portal.has_read_ticket(text),
  portal.has_file_ticket(text),
  portal.sensitive_actor_emails(uuid[]),
  portal.has_delete_ticket(text),
  portal.log_sensitive_access(public.sensitive_access_kind, uuid, uuid, text),
  portal.begin_sensitive_unlock_attempt(uuid),
  portal.record_sensitive_unlock_failure(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  portal.opened_in_unlock(uuid),
  portal.has_read_ticket(text),
  portal.has_file_ticket(text),
  portal.sensitive_actor_emails(uuid[]),
  portal.has_delete_ticket(text),
  portal.log_sensitive_access(public.sensitive_access_kind, uuid, uuid, text),
  portal.begin_sensitive_unlock_attempt(uuid),
  portal.record_sensitive_unlock_failure(uuid)
to authenticated, service_role;
