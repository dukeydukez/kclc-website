-- KCLC staff portal: 24-month retention (Corex default: 24 months after last
-- activity). Until now suspended profiles, the audit log, forum content, plan
-- history, Word drafts and events were kept forever.
--
-- 1. profiles.status_changed_at: when the status last changed. Backfilled from
--    the newest 'profile.status' audit row; where there is none, pending rows
--    take created_at, approved rows approved_at (or created_at), and suspended
--    or declined rows take now(), so a missing record starts the clock today
--    rather than deleting anyone early. stamp_profile_status keeps it current
--    on every status change. Through the API it is read-only (the trigger puts
--    the old value back); trusted writers (service role, migration role) may
--    set it, as the other profile guards allow.
-- 2. guard_word_draft: a decided (posted or skipped) draft stays frozen, except
--    that prune_stale_records may delete one untouched for 24 months. The job
--    flags itself with the transaction-local setting portal.retention_prune.
--    Nobody else has a delete grant on word_drafts, and the bypass also
--    requires current_user to be none of anon, authenticated or service_role
--    (inside the security definer job it is the owner), so the flag opens
--    nothing for API roles even if a grant is added later.
-- 3. portal.prune_stale_records() returns jsonb, service_role only. "Cutoff" is
--    now() - 24 months. Rules:
--      profiles       status suspended or declined, and both status_changed_at
--                     and auth.users.last_sign_in_at (if any) before the
--                     cutoff. Approved and pending people are never deleted.
--                     The job deletes the auth.users row, which cascades to the
--                     profile. If hosted Supabase refuses that from SQL
--                     (42501, or a foreign key such as storage ownership), it
--                     deletes the profile alone and the auth user is left for
--                     a manual delete (Dashboard > Authentication > Users, or
--                     auth.admin.deleteUser). auth_users_without_profile counts
--                     every auth user with no profile (left by this run or any
--                     earlier one, or made some other way), so the manual
--                     backlog shows in every report.
--                     Deleting a profile follows the existing foreign keys:
--                     their own rows (memberships, calendar feed, reactions,
--                     section visits, rate-limit logs) go; posts, threads,
--                     replies, files, events, plan stamps and comments by them
--                     stay, with the author set to null. Nobody else's content
--                     is deleted.
--      forum_threads  not pinned, and no activity (created, edited, last reply,
--                     removed) on the thread or any reply since the cutoff.
--                     Pinned threads stay until someone unpins them. Replies, reactions
--                     and attachment rows go with the thread; a Word draft that
--                     posted it keeps its row with thread_id null.
--      word_drafts    created, updated, reminded and decided before the cutoff.
--      events         created, updated and ended before the cutoff, and either
--                     one-off or repeating with an end date before the cutoff.
--                     Repeats with no end date are still running and stay.
--      plan_comments  a comment thread (top-level comment and its replies) with
--                     nothing written or resolved since the cutoff.
--      plan_snapshots submitted before the cutoff, except each ministry's
--                     newest, which the current plan still reads. The
--                     ministry_plans row itself is kept: one per ministry, the
--                     live plan, not a person's record.
--      audit_log      rows created before the cutoff.
--    Posts, files, folders and ministries are out of scope.
--    It ends by writing one audit row, action 'retention.prune', whose detail
--    is the report it returns.
--    Storage: nothing here deletes objects. Forum attachment rows that go with
--    a thread, and avatars of deleted profiles, become orphans that the hourly
--    /api/portal/storage-sweep already removes (portal.forum_orphan_paths and
--    portal.avatar_orphan_paths, older than 3 hours). Folder files are not
--    deleted, so they leave no orphans.
-- 4. pg_cron job 'portal-prune-stale-records' at 08:45 UTC daily (30 minutes
--    after portal-prune-logs), guarded the same way as
--    20261222000900_portal_schedule_prune_logs.sql. After pushing, confirm:
--    select jobname, schedule, command from cron.job;

-- 1 ---------------------------------------------------------------------------
alter table public.profiles
  add column status_changed_at timestamptz not null default now();

update public.profiles p
   set status_changed_at = coalesce(
     (select max(a.created_at) from public.audit_log a
       where a.action = 'profile.status' and a.target_type = 'profile' and a.target_id = p.id),
     case p.status
       when 'pending' then p.created_at
       when 'approved' then coalesce(p.approved_at, p.created_at)
       else now()
     end);

-- Runs as the caller (no security definer) so current_user tells API roles apart.
create function portal.stamp_profile_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    new.status_changed_at := now();
  elsif current_user in ('authenticated', 'anon') then
    new.status_changed_at := old.status_changed_at;
  end if;
  return new;
end
$$;

create trigger stamp_profile_status
  before update on public.profiles
  for each row execute function portal.stamp_profile_status();

-- 2 ---------------------------------------------------------------------------
create or replace function portal.guard_word_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('posted', 'skipped')
       and not (coalesce(current_setting('portal.retention_prune', true), '') = 'on'
                and current_user not in ('anon', 'authenticated', 'service_role')
                and greatest(old.created_at, old.updated_at, old.reminded_at, old.decided_at)
                    < now() - interval '24 months') then
      raise exception 'already decided' using errcode = '55000';
    end if;
    return old;
  end if;

  if old.status in ('posted', 'skipped') then
    -- Only thread_id and decided_by going to null (the foreign keys' set nulls), with nothing else changed.
    if (new.thread_id is null or new.thread_id is not distinct from old.thread_id)
       and (new.decided_by is null or new.decided_by is not distinct from old.decided_by)
       and (new.thread_id is distinct from old.thread_id or new.decided_by is distinct from old.decided_by)
       and (to_jsonb(new) - 'thread_id' - 'decided_by') = (to_jsonb(old) - 'thread_id' - 'decided_by') then
      return new;
    end if;
    raise exception 'already decided' using errcode = '55000';
  end if;
  return new;
end
$$;

-- 3 ---------------------------------------------------------------------------
create function portal.prune_stale_records()
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  cutoff timestamptz := now() - interval '24 months';
  cutoff_day date := ((now() - interval '24 months') at time zone 'America/Toronto')::date;
  stale uuid;
  n integer;
  profiles_deleted integer := 0;
  auth_deleted integer := 0;
  auth_without_profile integer;
  threads_deleted integer;
  drafts_deleted integer;
  events_deleted integer;
  comments_deleted integer;
  snapshots_deleted integer;
  audit_deleted integer;
  report jsonb;
begin
  -- Profiles: suspended or declined, quiet for 24 months.
  for stale in
    select p.id
      from public.profiles p
      left join auth.users u on u.id = p.id
     where p.status in ('suspended', 'declined')
       and greatest(p.status_changed_at, u.last_sign_in_at) < cutoff
  loop
    begin
      delete from auth.users where id = stale;
      get diagnostics n = row_count;
      auth_deleted := auth_deleted + n;
    exception when insufficient_privilege or foreign_key_violation then
      n := 0;
    end;
    delete from public.profiles where id = stale;
    profiles_deleted := profiles_deleted + 1;
  end loop;

  -- Every auth user with no profile, not only the ones this run left behind.
  select count(*) into auth_without_profile
    from auth.users u
   where not exists (select 1 from public.profiles p where p.id = u.id);

  -- Unpinned forum threads with no activity on the thread or any reply.
  delete from public.forum_threads t
   where not t.pinned
     and greatest(t.created_at, t.edited_at, t.last_activity_at, t.removed_at) < cutoff
     and not exists (
       select 1 from public.forum_replies r
        where r.thread_id = t.id
          and greatest(r.created_at, r.edited_at, r.removed_at) >= cutoff);
  get diagnostics threads_deleted = row_count;

  -- Word drafts, decided or not (guard_word_draft lets this job through).
  perform set_config('portal.retention_prune', 'on', true);
  delete from public.word_drafts d
   where greatest(d.created_at, d.updated_at, d.reminded_at, d.decided_at) < cutoff;
  get diagnostics drafts_deleted = row_count;
  perform set_config('portal.retention_prune', '', true);

  -- Events that are over and untouched.
  delete from public.events e
   where greatest(e.created_at, e.updated_at, e.ends_at) < cutoff
     and (e.recurrence = 'none' or e.recurrence_until < cutoff_day);
  get diagnostics events_deleted = row_count;

  -- Plan comment threads with nothing written or resolved.
  with roots as (
    select c.id
      from public.plan_comments c
     where c.parent_id is null
       and greatest(c.created_at, c.resolved_at) < cutoff
       and not exists (
         select 1 from public.plan_comments r
          where r.parent_id = c.id
            and greatest(r.created_at, r.resolved_at) >= cutoff)
  )
  delete from public.plan_comments c
   where c.id in (select id from roots) or c.parent_id in (select id from roots);
  get diagnostics comments_deleted = row_count;

  -- Old plan snapshots, keeping each ministry's newest.
  delete from public.plan_snapshots s
   where s.submitted_at < cutoff
     and exists (select 1 from public.plan_snapshots newer
                  where newer.ministry_id = s.ministry_id and newer.number > s.number);
  get diagnostics snapshots_deleted = row_count;

  delete from public.audit_log a where a.created_at < cutoff;
  get diagnostics audit_deleted = row_count;

  report := jsonb_build_object(
    'profiles_deleted', profiles_deleted,
    'auth_users_deleted', auth_deleted,
    'auth_users_without_profile', auth_without_profile,
    'forum_threads_deleted', threads_deleted,
    'word_drafts_deleted', drafts_deleted,
    'events_deleted', events_deleted,
    'plan_comments_deleted', comments_deleted,
    'plan_snapshots_deleted', snapshots_deleted,
    'audit_log_deleted', audit_deleted);

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values (null, 'retention.prune', 'retention', null, report);

  return report;
end
$$;

revoke all on function portal.stamp_profile_status() from public, anon, authenticated;
revoke all on function portal.guard_word_draft() from public, anon, authenticated;
revoke all on function portal.prune_stale_records() from public, anon, authenticated;
grant execute on function portal.prune_stale_records() to service_role;

-- 4 ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('portal-prune-stale-records', '45 8 * * *', 'select portal.prune_stale_records()');
  else
    raise warning 'pg_cron is not available here; portal-prune-stale-records was not scheduled';
  end if;
end
$$;
