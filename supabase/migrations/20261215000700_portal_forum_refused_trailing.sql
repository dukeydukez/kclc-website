-- KCLC staff portal (Phase 2): close the trailing-dot gap in the forum file
-- blocklist (final fix wave re-review, N2).
--
-- portal.forum_file_refused() (0600) matched the extension at the very end of
-- the name, so "Sign in again.html." or "Sign in again.html " slipped past.
-- signDownload uses the row's name as the download filename, and Windows drops
-- trailing dots and spaces when it saves a file, leaving "Sign in again.html".
-- The name is now trimmed of trailing dots and whitespace before the check.
-- 0600 stays as reviewed; this only replaces the function body. Same
-- signature, so its grants and every caller (guard_forum_attachment) carry on.

create or replace function portal.forum_file_refused(file_name text, file_mime text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select regexp_replace(lower(coalesce(file_name, '')), '[[:space:].]+$', '')
           ~ '\.(html?|svg|xhtml|xht|js|mjs|cjs|exe|bat|cmd|com|sh|ps1|msi|dmg|app|jar|vbs|scr)$'
      or lower(coalesce(file_mime, '')) in (
        'text/html', 'application/xhtml+xml', 'image/svg+xml',
        'text/javascript', 'application/javascript', 'application/x-javascript'
      )
$$;

revoke all on function portal.forum_file_refused(text, text) from public, anon, authenticated;
grant execute on function portal.forum_file_refused(text, text) to authenticated, service_role;
