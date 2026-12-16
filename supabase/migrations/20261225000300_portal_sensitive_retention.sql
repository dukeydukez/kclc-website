-- KCLC staff portal: sensitive folders, part 3 of 3 (retention and the folder
-- orphan listing). Spec: docs/superpowers/specs/2026-12-16-sensitive-folders-design.md.
--
-- 1. portal.prune_sensitive_access_log() returns integer, service_role only:
--    deletes access record rows older than 24 months (the Corex default,
--    confirmed by Dwayne) and sensitive_unlocks rows older than a day (an
--    unlock lasts 15 minutes; a day keeps a little history for support).
--    Returns how many rows it deleted from both. It doesn't recreate
--    prune_stale_records() or prune_logs(), so it can't collide with another
--    branch.
-- 2. portal.folder_orphan_paths(): names of portal-files objects in a
--    sensitive folder (<folder_id>/<name>, portal.path_folder) with no files
--    row, more than 3 hours old (the signed upload token lasts 2).
--    service_role only. It deletes nothing; the hourly
--    /api/portal/storage-sweep route removes them through the Storage API,
--    beside portal.forum_orphan_paths() and portal.avatar_orphan_paths(). It
--    covers an upload finished after a sensitive folder relocked (the files
--    row and the object check need a live unlock, so it is never listed) and
--    an abandoned sensitive upload. Normal folders' orphans are left to the
--    manual monthly sweep in SECURITY-PLAN, as before.
-- 3. Sweep race: the sweep lists, then removes. If finishUpload added a files
--    row in between, the object would go while its row stayed. So
--    files_sensitive_insert (20261225000100) is altered: in a sensitive folder
--    a files row can't be added for a portal-files object older than 150
--    minutes (portal.upload_too_old). The sweep only lists objects older than
--    3 hours, so a listed object can never gain a row; the 30 minutes between
--    covers a transaction that started just before the limit. The upload
--    token lasts 2 hours, so a real finish is never refused. Same policy name,
--    so the eleven '%sensitive%' policies are unchanged.
-- 4. pg_cron job 'portal-prune-sensitive' at 08:35 UTC daily, inside the same
--    pg_available_extensions check as 20261222000900_portal_schedule_prune_logs.sql
--    (PGlite has no pg_cron: it warns and skips). cron.schedule() upserts by
--    job name, so a re-run replaces the job. After pushing, confirm:
--    select jobname, schedule, command from cron.job;

-- 1 ---------------------------------------------------------------------------
create function portal.prune_sensitive_access_log()
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  record_deleted integer;
  unlocks_deleted integer;
begin
  delete from public.sensitive_access_log l where l.at < now() - interval '24 months';
  get diagnostics record_deleted = row_count;

  delete from public.sensitive_unlocks u where u.unlocked_at < now() - interval '1 day';
  get diagnostics unlocks_deleted = row_count;

  return record_deleted + unlocks_deleted;
end
$$;

-- 2 ---------------------------------------------------------------------------
create function portal.folder_orphan_paths()
returns setof text
language sql stable security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'portal-files'
    and portal.folder_is_sensitive(portal.path_folder(o.name))
    and o.created_at < now() - interval '3 hours'
    and not exists (select 1 from public.files fi where fi.storage_path = o.name)
  order by o.name
$$;

revoke all on function
  portal.prune_sensitive_access_log(),
  portal.folder_orphan_paths()
from public, anon, authenticated, service_role;
grant execute on function
  portal.prune_sensitive_access_log(),
  portal.folder_orphan_paths()
to service_role;

-- 3 ---------------------------------------------------------------------------
create function portal.upload_too_old(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from storage.objects o
    where o.bucket_id = 'portal-files'
      and o.name = path
      and o.created_at < now() - interval '150 minutes'
  )
$$;

revoke all on function portal.upload_too_old(text) from public, anon, authenticated, service_role;
grant execute on function portal.upload_too_old(text) to authenticated, service_role;

alter policy files_sensitive_insert on public.files
  with check (
    not portal.folder_is_sensitive(folder_id)
    or (
      portal.can_open_sensitive(folder_id)
      and post_id is null
      and not portal.upload_too_old(storage_path)
    )
  );

-- 4 ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('portal-prune-sensitive', '35 8 * * *', 'select portal.prune_sensitive_access_log()');
  else
    raise warning 'pg_cron is not available here; portal-prune-sensitive was not scheduled';
  end if;
end
$$;
