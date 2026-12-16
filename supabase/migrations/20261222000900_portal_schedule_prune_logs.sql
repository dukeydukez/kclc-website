-- KCLC staff portal: run portal.prune_logs() daily (LAUNCH-CHECKLIST, section 1).
--
-- prune_logs() deletes old rows from the rate-limit and send logs (contact,
-- announcement email, upload, forum and, from 20261222, auth throttle). Until
-- now nothing called it, so the logs grew without limit.
--
-- Schedule: 08:15 UTC daily (03:15 Toronto in winter, 04:15 in summer).
-- pg_cron runs in UTC. cron.schedule() upserts by job name, so re-running this
-- migration replaces the job rather than adding a second one.
--
-- The in-memory test database (PGlite) has no pg_cron, so the block only acts
-- where the extension is available and warns otherwise. After pushing, confirm
-- on the hosted database: select jobname, schedule, command from cron.job;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('portal-prune-logs', '15 8 * * *', 'select portal.prune_logs()');
  else
    raise warning 'pg_cron is not available here; portal-prune-logs was not scheduled';
  end if;
end
$$;
