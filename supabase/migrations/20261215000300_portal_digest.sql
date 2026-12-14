-- KCLC staff portal (Phase 2): the weekly digest opt-out and its run ledger.
--
-- Access model
--   * profiles.email_digest (default true) is each person's own switch. The
--     table-level update grant to `authenticated` covers it and
--     portal.guard_profile_update doesn't name it, so people change their own.
--     There is no column select grant to `authenticated`: a person reads their
--     own value through portal.my_access(), and nobody reads anyone else's.
--   * portal.digest_runs has one row per week (the Monday, Toronto time). Only
--     the service role reads or writes it, through claim_digest_week and
--     finish_digest_week, so two cron calls for one week send one digest.
--   * A claim that never finished (the sender died) can be taken over after 30
--     minutes. A finished week is never claimed again.

-- 1 ---------------------------------------------------------------------------
alter table public.profiles add column email_digest boolean not null default true;

-- my_access gains the caller's own digest preference (the account page).
drop function portal.my_access();
create function portal.my_access()
returns table (
  status public.account_status,
  church_role public.church_role,
  mfa_required_from date,
  email_announcements boolean,
  email_digest boolean
)
language sql stable security definer
set search_path = ''
as $$
  select p.status, p.church_role, p.mfa_required_from, p.email_announcements, p.email_digest
  from public.profiles p
  where p.id = (select auth.uid())
$$;

-- 2 ---------------------------------------------------------------------------
create table portal.digest_runs (
  week_start date primary key,
  claimed_at timestamptz not null default now(),
  finished_at timestamptz,
  sent integer not null default 0,
  failed integer not null default 0,
  skipped integer not null default 0
);

alter table portal.digest_runs enable row level security;
revoke all on portal.digest_runs from public, anon, authenticated;
grant select, insert, update, delete on portal.digest_runs to service_role;

-- True when the caller now owns this week's send: no row existed, or the row
-- is unfinished and was claimed more than 30 minutes ago. The upsert is one
-- statement, so two concurrent callers can't both win.
create function portal.claim_digest_week(p_week date)
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  won date;
begin
  if p_week is null then
    return false;
  end if;

  insert into portal.digest_runs as r (week_start) values (p_week)
  on conflict (week_start) do update
    set claimed_at = now()
    where r.finished_at is null and r.claimed_at < now() - interval '30 minutes'
  returning r.week_start into won;

  return won is not null;
end
$$;

-- Stamps the week finished with its counts.
create function portal.finish_digest_week(p_week date, p_sent integer, p_failed integer, p_skipped integer)
returns void
language sql volatile security definer
set search_path = ''
as $$
  update portal.digest_runs
  set finished_at = now(),
      sent = coalesce(p_sent, 0),
      failed = coalesce(p_failed, 0),
      skipped = coalesce(p_skipped, 0)
  where week_start = p_week
$$;

-- Privileges: revoke first, then grant only what callers need. my_access
-- repeats migration 20261214000800's grants (a dropped function loses them).
revoke all on function
  portal.my_access(),
  portal.claim_digest_week(date),
  portal.finish_digest_week(date, integer, integer, integer)
from public, anon, authenticated;
grant execute on function portal.my_access() to authenticated, service_role;
grant execute on function
  portal.claim_digest_week(date),
  portal.finish_digest_week(date, integer, integer, integer)
to service_role;
