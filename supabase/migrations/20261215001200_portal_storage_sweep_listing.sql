-- KCLC staff portal (Phase 2): the forum orphan sweep lists, the app deletes.
--
-- Hosted Supabase blocks SQL deletes on storage.objects with a statement-level
-- trigger (since March 2026), and a SQL delete that got through would leave
-- the bytes behind. So portal.sweep_forum_orphans() (20261215000600) would
-- fail on hosted.
--
-- 1. portal.sweep_forum_orphans() is dropped.
-- 2. portal.forum_orphan_paths(): the same selection, forum objects in
--    portal-files with no attachment row that are more than 3 hours old (the
--    signed upload token lasts 2), returned as names. It deletes nothing.
--    service_role only. The /api/portal/storage-sweep cron route removes them
--    through the Storage API, next to portal.avatar_orphan_paths() (1000).

-- 1 ---------------------------------------------------------------------------
drop function portal.sweep_forum_orphans();

-- 2 ---------------------------------------------------------------------------
create function portal.forum_orphan_paths()
returns setof text
language sql stable security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'portal-files'
    and o.name like 'forum/%'
    and o.created_at < now() - interval '3 hours'
    and not exists (select 1 from public.forum_attachments a where a.storage_path = o.name)
  order by o.name
$$;

revoke all on function portal.forum_orphan_paths() from public, anon, authenticated;
grant execute on function portal.forum_orphan_paths() to service_role;
