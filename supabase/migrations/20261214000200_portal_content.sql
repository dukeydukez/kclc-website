-- KCLC staff portal: ministry updates (posts), the file library and its bucket.
--
-- Access model
--   * Posts: every approved person reads them. Leads post into their own ministry;
--     leadership and admins post church-wide (ministry_id null). The author, a lead
--     of the post's ministry or an admin edits and pins. Only an admin deletes.
--   * Folders decide file access:
--       all        -> every approved person reads;
--       leadership -> leadership and admins read;
--       ministry   -> that ministry's members plus leadership and admins read.
--     Uploads into church-wide folders need leadership or above; uploads into a
--     ministry folder need membership of that ministry or leadership.
--     Deletes need a lead of the folder's ministry or an admin, and are audited.
--     A storage object can only be deleted once its files row is gone, so the
--     audited row delete is the only way to remove content.
--   * Storage objects in `portal-files` follow the folder in the first path
--     segment: `<folder_id>/<uuid>-<safe-name>`. A guessed path in a folder the
--     caller can't see returns nothing.
--   * Every table carries the restrictive portal.mfa_satisfied() gate, and the
--     storage policies include it too.

-- Enums ----------------------------------------------------------------------
create type public.manifest_priority as enum ('growth', 'provision', 'impact');
create type public.folder_visibility as enum ('all', 'leadership', 'ministry');

-- Tables ---------------------------------------------------------------------
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid references public.ministries (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 20000),
  priority public.manifest_priority,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create index posts_ministry_created_idx on public.posts (ministry_id, created_at desc);
create index posts_created_idx on public.posts (created_at desc);

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  ministry_id uuid references public.ministries (id) on delete restrict,
  visibility public.folder_visibility not null default 'all',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  -- 'ministry' folders belong to a ministry; 'leadership' folders are church-wide;
  -- 'all' folders may be church-wide or a ministry's all-staff folder.
  check (
    (visibility = 'ministry' and ministry_id is not null)
    or (visibility = 'leadership' and ministry_id is null)
    or visibility = 'all'
  ),
  unique nulls not distinct (ministry_id, name)
);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.folders (id) on delete restrict,
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 255),
  size_bytes bigint not null check (size_bytes between 0 and 52428800),
  mime text not null check (char_length(mime) <= 255),
  uploaded_by uuid references public.profiles (id) on delete set null,
  post_id uuid references public.posts (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Path convention: <folder_id>/<object name>, one level deep.
  check (storage_path ~ '^[^/]+/[^/]+$' and split_part(storage_path, '/', 1) = folder_id::text)
);

create index files_folder_idx on public.files (folder_id, created_at desc);
create index files_post_idx on public.files (post_id) where post_id is not null;

-- Helpers --------------------------------------------------------------------

-- Folder id from a storage object name, or null when the name doesn't follow
-- `<uuid>/<name>`. Null keeps policies from raising on a malformed path.
create function portal.path_folder(path text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select case
    when path ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
      then split_part(path, '/', 1)::uuid
  end
$$;

create function portal.can_see_folder(folder uuid)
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
            when 'ministry' then portal.is_member(f.ministry_id) or portal.is_leadership()
            else false
          end
  )
$$;

create function portal.can_upload_to(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.folders f
    where f.id = folder
      and portal.can_see_folder(f.id)
      and case
            when f.ministry_id is null then portal.is_leadership()
            else portal.is_member(f.ministry_id) or portal.is_leadership()
          end
  )
$$;

-- Deleting files: a lead of the folder's ministry, or an admin.
create function portal.can_manage_folder(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_admin() or exists (
    select 1 from public.folders f
    where f.id = folder
      and f.ministry_id is not null
      and portal.is_lead(f.ministry_id)
  )
$$;

-- True while a files row still points at this storage path. Object deletes
-- wait for the row to go first, so every removal passes through the audited
-- row delete.
create function portal.file_row_exists(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.files f where f.storage_path = path)
$$;

-- Posting: church-wide needs leadership or above; a ministry needs its lead
-- (or an admin).
create function portal.can_post_to(ministry uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when ministry is null then portal.is_leadership()
    else portal.is_lead(ministry) or portal.is_admin()
  end
$$;

-- Triggers -------------------------------------------------------------------

-- Stamps created_at/edited_at, and keeps author and created date fixed for API
-- callers. A post can only move to a ministry the caller may post to.
-- Runs as the caller (no security definer) so current_user tells API roles apart.
create function portal.stamp_post()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    if api then
      new.created_at := now();
      new.edited_at := null;
    end if;
    return new;
  end if;

  if api then
    if new.author_id is distinct from old.author_id
       or new.created_at is distinct from old.created_at then
      raise exception 'post author and created date are read-only' using errcode = '42501';
    end if;
    if new.ministry_id is distinct from old.ministry_id
       and not portal.can_post_to(new.ministry_id) then
      raise exception 'you cannot post to that ministry' using errcode = '42501';
    end if;
  end if;

  if new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.priority is distinct from old.priority then
    new.edited_at := now();
  elsif api then
    new.edited_at := old.edited_at;
  end if;

  return new;
end
$$;

create trigger stamp_post
  before insert or update on public.posts
  for each row execute function portal.stamp_post();

-- File deletes are audited. SECURITY DEFINER because `authenticated` has no
-- insert on audit_log.
create function portal.audit_file_delete()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'file.delete', 'file', old.id,
          jsonb_build_object(
            'name', old.name,
            'folder_id', old.folder_id,
            'storage_path', old.storage_path,
            'uploaded_by', old.uploaded_by
          ));
  return old;
end
$$;

create trigger audit_file_delete
  after delete on public.files
  for each row execute function portal.audit_file_delete();

-- Function privileges --------------------------------------------------------
revoke all on function
  portal.path_folder(text),
  portal.can_see_folder(uuid),
  portal.can_upload_to(uuid),
  portal.can_manage_folder(uuid),
  portal.file_row_exists(text),
  portal.can_post_to(uuid),
  portal.stamp_post(),
  portal.audit_file_delete()
from public, anon, authenticated;
grant execute on function
  portal.path_folder(text),
  portal.can_see_folder(uuid),
  portal.can_upload_to(uuid),
  portal.can_manage_folder(uuid),
  portal.file_row_exists(text),
  portal.can_post_to(uuid)
to authenticated, service_role;

-- Table privileges -----------------------------------------------------------
revoke all on public.posts, public.folders, public.files from public, anon, authenticated;
grant select, insert, update, delete on public.posts, public.folders to authenticated;
grant select, insert, delete on public.files to authenticated;
grant all on public.posts, public.folders, public.files to service_role;

-- Row level security ---------------------------------------------------------
alter table public.posts enable row level security;
alter table public.folders enable row level security;
alter table public.files enable row level security;

create policy posts_mfa_gate on public.posts as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy folders_mfa_gate on public.folders as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy files_mfa_gate on public.files as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

-- posts
create policy posts_select on public.posts
  for select to authenticated
  using ((select portal.is_approved()));

create policy posts_insert on public.posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and portal.can_post_to(ministry_id)
  );

create policy posts_update on public.posts
  for update to authenticated
  using (
    (author_id = (select auth.uid()) and (select portal.is_approved()))
    or portal.is_lead(ministry_id)
    or (select portal.is_admin())
  )
  with check (
    (author_id = (select auth.uid()) and (select portal.is_approved()))
    or portal.is_lead(ministry_id)
    or (select portal.is_admin())
  );

create policy posts_delete on public.posts
  for delete to authenticated
  using ((select portal.is_admin()));

-- folders: read per visibility; managed by admins.
create policy folders_select on public.folders
  for select to authenticated
  using (portal.can_see_folder(id));

create policy folders_admin_write on public.folders
  for all to authenticated
  using ((select portal.is_admin()))
  with check ((select portal.is_admin()));

-- files
create policy files_select on public.files
  for select to authenticated
  using (portal.can_see_folder(folder_id));

create policy files_insert on public.files
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and portal.can_upload_to(folder_id)
    and (
      post_id is null
      or exists (
        select 1 from public.posts p
        where p.id = post_id and p.author_id = (select auth.uid())
      )
    )
  );

create policy files_delete on public.files
  for delete to authenticated
  using (portal.can_manage_folder(folder_id));

-- Storage --------------------------------------------------------------------
-- Private bucket. The bucket itself refuses anything over 50 MB or outside the
-- allowed types (no HTML, SVG or scripts).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portal-files',
  'portal-files',
  false,
  52428800,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'audio/mpeg',
    'audio/mp4',
    'audio/x-m4a',
    'audio/wav',
    'audio/x-wav',
    'video/mp4',
    'video/quicktime'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No update policy: objects are never overwritten (no upsert).
create policy portal_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'portal-files'
    and portal.can_see_folder(portal.path_folder(name))
    and (select portal.mfa_satisfied())
  );

create policy portal_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'portal-files'
    and portal.can_upload_to(portal.path_folder(name))
    and (select portal.mfa_satisfied())
  );

create policy portal_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'portal-files'
    and portal.can_manage_folder(portal.path_folder(name))
    and not portal.file_row_exists(name)
    and (select portal.mfa_satisfied())
  );

-- Seed folders ---------------------------------------------------------------
insert into public.folders (name, ministry_id, visibility, sort_order) values
  ('Templates & Forms', null, 'all', 10),
  ('Brand & Media', null, 'all', 20),
  ('Policies', null, 'all', 30),
  ('2027 Vision', null, 'all', 40),
  ('Meeting Notes', null, 'leadership', 50),
  ('Board & Finance', null, 'leadership', 60);
