-- KCLC staff portal (Phase 2): forum upload hardening (final review, security
-- M1, L2 and L3).
--
-- 1. portal.upload_hourly_cap(): the one place the 50-an-hour number lives.
--    portal.record_upload() (Phase 1, 0800) now reads it.
-- 2. portal.under_upload_cap(): true while the caller has stored fewer than
--    the cap's worth of objects in portal-files in the last hour. It counts
--    the objects themselves, so an upload made straight to storage with the
--    caller's own token, never asking record_upload, is still capped. The
--    forum storage insert policy (portal_forum_insert) now requires it.
-- 3. portal.sweep_forum_orphans(): deletes forum objects that no attachment
--    row points at and that are more than 3 hours old (the signed upload token
--    lasts 2), and returns how many it deleted. service_role only. Schedule it
--    with pg_cron next to portal.prune_logs() (LAUNCH-CHECKLIST); this
--    migration schedules nothing.
-- 4. portal.guard_forum_attachment() now checks the stored object, not the
--    row: for API callers the object must exist in portal-files, its
--    metadata size and mimetype must match the row, and neither the display
--    name nor the object name may end in an extension a browser or desktop
--    runs (.html, .svg, .js, .exe and the rest below), nor carry a MIME type
--    a browser renders as a page or script. Every refusal here is 23514: the
--    caller is allowed to attach to this post, the file itself fails a check,
--    the same family as the five-per-post limit.

-- 1 ---------------------------------------------------------------------------
create function portal.upload_hourly_cap()
returns integer
language sql immutable
set search_path = ''
as $$
  select 50
$$;

create or replace function portal.record_upload()
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  recent integer;
begin
  if me is null or not portal.is_approved() or not portal.mfa_satisfied() then
    return false;
  end if;

  -- Serializes one uploader's calls until commit (READ COMMITTED, as record_contact).
  perform pg_advisory_xact_lock(hashtext('portal.upload_log:' || me::text));

  select count(*) into recent
  from portal.upload_log l
  where l.uploader_id = me and l.uploaded_at > now() - interval '1 hour';
  if recent >= portal.upload_hourly_cap() then
    return false;
  end if;

  insert into portal.upload_log (uploader_id) values (me);
  return true;
end
$$;

-- 2 ---------------------------------------------------------------------------
create function portal.under_upload_cap()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (
       select count(*)
       from storage.objects o
       where o.bucket_id = 'portal-files'
         and o.owner_id = (select auth.uid())::text
         and o.created_at > now() - interval '1 hour'
     ) < portal.upload_hourly_cap()
$$;

drop policy portal_forum_insert on storage.objects;
create policy portal_forum_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'portal-files'
    and (
      portal.can_reply(portal.forum_path_thread(name))
      or exists (
        select 1 from public.forum_threads t
        where t.id = portal.forum_path_thread(name)
          and t.author_id = (select auth.uid())
          and portal.can_see_thread(t.id)
      )
    )
    and (select portal.mfa_satisfied())
    and (select portal.under_upload_cap())
  );

-- 3 ---------------------------------------------------------------------------
create function portal.sweep_forum_orphans()
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  swept integer;
begin
  delete from storage.objects o
  where o.bucket_id = 'portal-files'
    and o.name like 'forum/%'
    and o.created_at < now() - interval '3 hours'
    and not exists (select 1 from public.forum_attachments a where a.storage_path = o.name);
  get diagnostics swept = row_count;
  return swept;
end
$$;

-- 4 ---------------------------------------------------------------------------
-- Extensions and MIME types the portal never stores in the forum: pages,
-- scripts and executables a colleague could be tricked into opening.
create function portal.forum_file_refused(file_name text, file_mime text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select lower(coalesce(file_name, '')) ~ '\.(html?|svg|xhtml|xht|js|mjs|cjs|exe|bat|cmd|com|sh|ps1|msi|dmg|app|jar|vbs|scr)$'
      or lower(coalesce(file_mime, '')) in (
        'text/html', 'application/xhtml+xml', 'image/svg+xml',
        'text/javascript', 'application/javascript', 'application/x-javascript'
      )
$$;

create or replace function portal.guard_forum_attachment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  post_author uuid;
  attached integer;
  meta jsonb;
  found_object boolean;
begin
  if api then
    new.uploaded_by := (select auth.uid());
    new.created_at := now();
  end if;

  if new.reply_id is null then
    select t.author_id into post_author from public.forum_threads t where t.id = new.thread_id;
  else
    select r.author_id into post_author
    from public.forum_replies r
    where r.id = new.reply_id and r.thread_id = new.thread_id;
  end if;

  if post_author is null or post_author is distinct from new.uploaded_by then
    raise exception 'only the post author can attach files to it' using errcode = '42501';
  end if;

  -- Serializes attachments to one post until commit, so two at once can't both
  -- count four.
  perform pg_advisory_xact_lock(
    hashtext('public.forum_attachments:' || coalesce(new.reply_id, new.thread_id)::text));

  select count(*) into attached
  from public.forum_attachments a
  where a.thread_id = new.thread_id
    and a.reply_id is not distinct from new.reply_id;
  if attached >= 5 then
    raise exception 'a post can have at most 5 attachments' using errcode = '23514';
  end if;

  if portal.forum_file_refused(new.name, new.mime) or portal.forum_file_refused(new.storage_path, null) then
    raise exception 'that type of file can''t be attached' using errcode = '23514';
  end if;

  -- API callers: the row must describe the object actually stored. The lookup
  -- runs as the caller, whose own forum objects are readable to them
  -- (portal_forum_select), so it finds only an object they uploaded.
  if api then
    select true, o.metadata into found_object, meta
    from storage.objects o
    where o.bucket_id = 'portal-files' and o.name = new.storage_path;
    if found_object is null then
      raise exception 'the file was not uploaded' using errcode = '23514';
    end if;
    if (meta ->> 'size') is null
       or (meta ->> 'size') !~ '^[0-9]+$'
       or (meta ->> 'size')::bigint is distinct from new.size_bytes
       or lower(coalesce(meta ->> 'mimetype', '')) is distinct from lower(new.mime)
       or portal.forum_file_refused(null, meta ->> 'mimetype') then
      raise exception 'the attachment does not match the stored file' using errcode = '23514';
    end if;
  end if;

  return new;
end
$$;

-- Privileges: revoke first, then grant only what callers need. The storage
-- insert policy runs as the caller, so authenticated needs under_upload_cap;
-- it answers only for the caller's own objects.
revoke all on function
  portal.upload_hourly_cap(),
  portal.under_upload_cap(),
  portal.sweep_forum_orphans(),
  portal.forum_file_refused(text, text)
from public, anon, authenticated;
grant execute on function
  portal.upload_hourly_cap(),
  portal.under_upload_cap(),
  portal.forum_file_refused(text, text)
to authenticated, service_role;
grant execute on function portal.sweep_forum_orphans() to service_role;
