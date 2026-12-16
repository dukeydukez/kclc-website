-- KCLC staff portal: authenticator alerts and a reliable "verified at"
-- (security re-review N1), plus session-bound attempt forgiveness (N2).
-- Research and the approved approach (layers A, C, E):
-- docs/research/2026-12-16-supabase-mfa-factor-alerts.md.
--
-- 1. portal.mfa_factor_ledger: one row per two-step factor. enrolled_at,
--    first_verified_at (the first successful verify, never moved after) and
--    unenrolled_at. No secrets, no codes. RLS on, no policies; only definer
--    functions and the service role read it. Kept 24 months after removal.
-- 2. portal.security_alert_outbox: one row per alert. An event name, the
--    factor type, when it happened and the person's name as it was then (so a
--    retry sends the same email under the same Resend key); no factor id in
--    any email. The per-minute Vercel cron (/api/portal/security-alerts/drain)
--    emails the person and every approved super admin, then deletes the row.
--    A failed send is retried across the whole day (backoff 2, 4, 8, 16, then
--    every 30 minutes); a failure more than 24 hours after queueing marks the
--    row dead, kept 30 days, and writes 'mfa.alert_undelivered' to audit_log.
--    So does a row with nobody to email. At most 3 alerts per person per hour
--    are emailed; past that, each change still gets its mfa.* audit_log row,
--    with emailed false. Claims take each person's oldest alert first, so one
--    person's burst can't hold up anyone else's.
-- 3. portal.on_auth_mfa_audit(): after insert on auth.audit_log_entries, the
--    supported Auth table for triggers (a trigger on auth.mfa_factors worked
--    on staging but isn't on Supabase's supported list). Auth writes these rows in the same transaction as the
--    change, so the trigger body catches every error, records the failure in
--    public.audit_log (the super admins' audit tab) and raises a warning only:
--    it can never block sign-in or two-step. The WHEN clause keeps it off the
--    hot path (logins, token refreshes).
--      factor_in_progress        ledger row, enrolled now, no verified time.
--      verification_attempted    success only (Auth writes no row for a wrong
--                                code). The first one stamps first_verified_at
--                                and queues 'factor_added'; later ones do
--                                nothing.
--      factor_unenrolled,        stamps unenrolled_at and queues
--      factor_deleted            'factor_removed' for the factor's owner (an
--                                admin reset is factor_deleted).
--    Needs "Write audit logs to the database" on in the hosted dashboard
--    (Authentication > Audit Logs). Layer E below catches it being off.
-- 4. portal.sensitive_factor_ready: 24 hours from the ledger's
--    first_verified_at, not auth.mfa_factors.created_at (which starts at
--    enrolment: an enrolled factor with a parked challenge was never cleaned
--    up, so it could be verified after a day and pass at once). No ledger row,
--    no verified time, or a removal stamp: refused (fails closed). Removing a
--    verified factor restarts the 24 hours for the person's remaining one.
-- 5. Backfill, once, here: factors already verified when this runs get
--    first_verified_at = now() (source 'backfill'), so they wait a day after
--    the push like any new factor. Their real verified time isn't recorded
--    anywhere, and created_at would let a factor enrolled long ago but
--    verified just before the push through at once. Sensitive folders aren't
--    live yet, so the day's wait costs nothing. Spec Known limits says so.
-- 6. portal.reconcile_mfa_factor_ledger() (layer E), daily from pg_cron:
--    a verified factor with no verified ledger time gets one from now (so it
--    waits a day), an 'mfa.factor_unledgered' audit_log row and a
--    super-admin-only alert. A ledger factor gone from Auth is stamped
--    removed, quietly.
-- 7. Drain RPCs, service role only: security_alerts_due, claim_security_alerts
--    (reclaims sending rows older than 5 minutes, then claims each person's
--    oldest alerts first with for update skip locked), finish_security_alert.
--    Retention:
--    prune_security_alerts (dead alerts after 30 days, never-verified ledger
--    rows after 30 days, removed factors 24 months after removal).
-- 8. N2: public.sensitive_access_log gets session_id. Attempt rows take the
--    caller's session, unlock and refused rows take the granted session, and
--    begin_sensitive_unlock_attempt forgives an attempt only when an unlock
--    in the same session follows within 2 minutes. A null session is never
--    forgiven. begin_sensitive_unlock_attempt and grant_sensitive_unlock are
--    recreated from 20261225000200 with only those changes.
-- 9. pg_cron: portal-mfa-reconcile at 08:40 UTC and
--    portal-prune-security-alerts at 08:45 UTC, inside the same
--    pg_available_extensions check as 20261222000900 (PGlite warns and skips).
--    After pushing, confirm: select jobname, schedule, command from cron.job;

-- 1 ---------------------------------------------------------------------------
create table portal.mfa_factor_ledger (
  factor_id uuid primary key,
  user_id uuid not null,
  factor_type text check (char_length(factor_type) <= 20),
  enrolled_at timestamptz,
  first_verified_at timestamptz,
  unenrolled_at timestamptz,
  source text not null check (source in ('audit', 'backfill', 'reconcile')),
  created_at timestamptz not null default now()
);

create index mfa_factor_ledger_user_idx on portal.mfa_factor_ledger (user_id);

alter table portal.mfa_factor_ledger enable row level security;
revoke all on portal.mfa_factor_ledger from public, anon, authenticated, service_role;
grant select on portal.mfa_factor_ledger to service_role;

-- 2 ---------------------------------------------------------------------------
create table portal.security_alert_outbox (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,
  event text not null check (event in ('factor_added', 'factor_removed', 'factor_unledgered')),
  factor_type text check (char_length(factor_type) <= 20),
  occurred_at timestamptz not null default now(),
  dedupe_key text not null unique check (char_length(dedupe_key) <= 120),
  person_name text check (char_length(person_name) <= 200),
  status text not null default 'queued' check (status in ('queued', 'sending', 'dead')),
  attempts smallint not null default 0,
  send_after timestamptz not null default now(),
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create index security_alert_outbox_due_idx on portal.security_alert_outbox (send_after) where status = 'queued';

alter table portal.security_alert_outbox enable row level security;
revoke all on portal.security_alert_outbox from public, anon, authenticated, service_role;
grant select on portal.security_alert_outbox to service_role;

create function portal.queue_security_alert(
  p_profile uuid, p_event text, p_factor_type text, p_dedupe text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_emailed boolean;
begin
  perform pg_advisory_xact_lock(hashtext('security-alert:' || p_profile::text));
  if exists (select 1 from portal.security_alert_outbox o where o.dedupe_key = p_dedupe) then
    return;
  end if;

  -- Sent rows are deleted, so the hourly cap counts audit rows, not the outbox.
  v_emailed := (
    select count(*) from public.audit_log a
     where a.target_id = p_profile
       and a.action in ('mfa.factor_added', 'mfa.factor_removed', 'mfa.factor_unledgered')
       and a.created_at > now() - interval '1 hour'
       and coalesce(a.detail ->> 'emailed', 'true') = 'true'
  ) < 3;

  insert into public.audit_log (action, target_type, target_id, detail)
  values ('mfa.' || p_event, 'profile', p_profile,
          jsonb_build_object('factor_type', p_factor_type, 'emailed', v_emailed));

  if v_emailed then
    insert into portal.security_alert_outbox (profile_id, event, factor_type, dedupe_key, person_name)
    values (p_profile, p_event, p_factor_type, p_dedupe,
            left((select p.full_name from public.profiles p where p.id = p_profile), 200))
    on conflict (dedupe_key) do nothing;
  end if;
end;
$$;

-- 3 ---------------------------------------------------------------------------
create function portal.on_auth_mfa_audit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_action text;
  v_traits json;
  v_factor uuid;
  v_actor uuid;
  v_user uuid;
  v_type text;
  v_verified timestamptz;
begin
  begin
    v_action := new.payload ->> 'action';
    v_traits := new.payload -> 'traits';
    if v_traits is null
       or coalesce(v_traits ->> 'factor_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return null;
    end if;
    v_factor := (v_traits ->> 'factor_id')::uuid;
    if coalesce(new.payload ->> 'actor_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_actor := (new.payload ->> 'actor_id')::uuid;
    end if;

    if v_action in ('factor_in_progress', 'verification_attempted') then
      select f.user_id, f.factor_type::text into v_user, v_type from auth.mfa_factors f where f.id = v_factor;
      v_user := coalesce(v_user, v_actor);
      v_type := left(coalesce(v_type, v_traits ->> 'factor_type'), 20);
      if v_user is null then
        return null;
      end if;

      if v_action = 'factor_in_progress' then
        insert into portal.mfa_factor_ledger (factor_id, user_id, factor_type, enrolled_at, source)
        values (v_factor, v_user, v_type, now(), 'audit')
        on conflict (factor_id) do nothing;
      else
        -- Only the first verify sets the time; the returning row says it did.
        insert into portal.mfa_factor_ledger (factor_id, user_id, factor_type, first_verified_at, source)
        values (v_factor, v_user, v_type, now(), 'audit')
        on conflict (factor_id) do update
          set first_verified_at = excluded.first_verified_at
          where portal.mfa_factor_ledger.first_verified_at is null
            and portal.mfa_factor_ledger.unenrolled_at is null
        returning user_id into v_user;
        if found then
          perform portal.queue_security_alert(v_user, 'factor_added', v_type, 'added:' || v_factor);
        end if;
      end if;

    elsif v_action in ('factor_unenrolled', 'factor_deleted') then
      update portal.mfa_factor_ledger l
         set unenrolled_at = now()
       where l.factor_id = v_factor and l.unenrolled_at is null
      returning l.user_id, l.factor_type, l.first_verified_at into v_user, v_type, v_verified;
      if found then
        if v_verified is not null then
          perform portal.queue_security_alert(v_user, 'factor_removed', v_type, 'removed:' || v_factor);
        end if;
      elsif v_action = 'factor_unenrolled' and v_actor is not null and (v_traits ->> 'factor_status') = 'verified' then
        -- A verified factor the ledger never saw (before layer E caught it).
        perform portal.queue_security_alert(v_actor, 'factor_removed', null, 'removed:' || v_factor);
      end if;
    end if;
  exception when others then
    begin
      insert into public.audit_log (action, target_type, detail)
      values ('mfa.alert_failed', 'auth_audit', jsonb_build_object('sqlstate', sqlstate, 'event', left(v_action, 40)));
    exception when others then
      null;
    end;
    raise warning 'mfa factor alert failed: %', sqlstate;
  end;
  return null;
end;
$$;

create trigger portal_mfa_audit
  after insert on auth.audit_log_entries
  for each row
  when ((new.payload ->> 'action') in ('factor_in_progress', 'verification_attempted', 'factor_unenrolled', 'factor_deleted'))
  execute function portal.on_auth_mfa_audit();

-- 4 ---------------------------------------------------------------------------
create or replace function portal.sensitive_factor_ready(p_profile uuid, p_factor uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (
      select count(*) from auth.mfa_factors f
      where f.user_id = p_profile and f.status = 'verified'
    ) = 1
    and exists (
      select 1
      from auth.mfa_factors f
      join portal.mfa_factor_ledger l on l.factor_id = f.id
      where f.id = p_factor
        and f.user_id = p_profile
        and f.status = 'verified'
        and f.factor_type = 'totp'
        and l.user_id = p_profile
        and l.unenrolled_at is null
        and l.first_verified_at is not null
        and l.first_verified_at <= now() - interval '24 hours'
    )
    -- A verified factor removed in the last day restarts the clock.
    and not exists (
      select 1 from portal.mfa_factor_ledger r
      where r.user_id = p_profile
        and r.first_verified_at is not null
        and r.unenrolled_at > now() - interval '24 hours'
    )
$$;

-- 5 ---------------------------------------------------------------------------
-- Factors verified before the ledger existed: their verified time was never
-- recorded, so they count as verified now, once, here, and wait a day.
insert into portal.mfa_factor_ledger (factor_id, user_id, factor_type, enrolled_at, first_verified_at, source)
select f.id, f.user_id, left(f.factor_type::text, 20), f.created_at, now(), 'backfill'
from auth.mfa_factors f
where f.status = 'verified'
on conflict (factor_id) do nothing;

-- 6 ---------------------------------------------------------------------------
create function portal.reconcile_mfa_factor_ledger()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    insert into portal.mfa_factor_ledger (factor_id, user_id, factor_type, enrolled_at, first_verified_at, source)
    select f.id, f.user_id, left(f.factor_type::text, 20), f.created_at, now(), 'reconcile'
    from auth.mfa_factors f
    where f.status = 'verified'
      and not exists (
        select 1 from portal.mfa_factor_ledger l
        where l.factor_id = f.id and l.first_verified_at is not null
      )
    on conflict (factor_id) do update
      set first_verified_at = excluded.first_verified_at, source = 'reconcile'
      where portal.mfa_factor_ledger.first_verified_at is null
    returning factor_id, user_id, factor_type
  loop
    perform portal.queue_security_alert(v_row.user_id, 'factor_unledgered', v_row.factor_type, 'unledgered:' || v_row.factor_id);
    v_count := v_count + 1;
  end loop;

  update portal.mfa_factor_ledger l
     set unenrolled_at = now()
   where l.unenrolled_at is null
     and not exists (select 1 from auth.mfa_factors f where f.id = l.factor_id);

  return v_count;
end;
$$;

-- 7 ---------------------------------------------------------------------------
create function portal.security_alerts_due()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from portal.security_alert_outbox o where o.status = 'queued' and o.send_after <= now())
      or exists (select 1 from portal.security_alert_outbox o
                  where o.status = 'sending' and o.claimed_at < now() - interval '5 minutes')
$$;

create function portal.claim_security_alerts(p_limit int)
returns table (
  id uuid, event text, factor_type text, occurred_at timestamptz,
  person_email text, person_name text, admin_emails text[]
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'limit out of range' using errcode = '22023';
  end if;

  update portal.security_alert_outbox o
     set status = 'queued'
   where o.id in (select x.id from portal.security_alert_outbox x
                   where x.status = 'sending' and x.claimed_at < now() - interval '5 minutes'
                   for update skip locked);

  return query
  with ranked as (
    -- Each person's oldest alert first, then their next, so no one's backlog
    -- holds up anyone else's.
    select o.id
      from (select x.id, x.created_at,
                   row_number() over (partition by x.profile_id order by x.created_at) as turn
              from portal.security_alert_outbox x
             where x.status = 'queued' and x.send_after <= now()) o
     order by o.turn, o.created_at
     limit p_limit
  ),
  picked as (
    select o.id
      from portal.security_alert_outbox o
     where o.id in (select r.id from ranked r)
       and o.status = 'queued'
     for update skip locked
  ),
  claimed as (
    update portal.security_alert_outbox o
       set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
      from picked
     where o.id = picked.id
    returning o.id, o.profile_id, o.event, o.factor_type, o.occurred_at, o.created_at, o.person_name
  )
  select c.id, c.event, c.factor_type, c.occurred_at,
         nullif((select u.email from auth.users u where u.id = c.profile_id), '')::text,
         nullif(c.person_name, '')::text,
         array(select p.email from public.profiles p
                where p.church_role = 'super_admin' and p.status = 'approved'
                  and p.id <> c.profile_id and p.email <> ''
                order by p.email)
    from claimed c
   order by c.created_at;
end;
$$;

-- Sent: deleted (nothing to keep); with p_no_recipient (nobody to email) it
-- also writes 'mfa.alert_undelivered'. Failed: back off 2, 4, 8, 16, then
-- every 30 minutes; a failure more than 24 hours after queueing is dead and
-- writes 'mfa.alert_undelivered'. Audit detail: alert id, event, reason only.
create function portal.finish_security_alert(p_id uuid, p_sent boolean, p_no_recipient boolean default false)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_profile uuid;
  v_event text;
  v_status text;
begin
  if p_sent then
    delete from portal.security_alert_outbox o
     where o.id = p_id and o.status = 'sending'
    returning o.profile_id, o.event into v_profile, v_event;
    if found and coalesce(p_no_recipient, false) then
      insert into public.audit_log (action, target_type, target_id, detail)
      values ('mfa.alert_undelivered', 'profile', v_profile,
              jsonb_build_object('alert_id', p_id, 'event', v_event, 'reason', 'no_recipient'));
    end if;
    return;
  end if;

  update portal.security_alert_outbox o
     set status = case when o.created_at <= now() - interval '24 hours' then 'dead' else 'queued' end,
         send_after = now() + make_interval(mins => least(power(2, least(o.attempts, 5)), 30)::int)
   where o.id = p_id and o.status = 'sending'
  returning o.status, o.profile_id, o.event into v_status, v_profile, v_event;
  if v_status = 'dead' then
    insert into public.audit_log (action, target_type, target_id, detail)
    values ('mfa.alert_undelivered', 'profile', v_profile,
            jsonb_build_object('alert_id', p_id, 'event', v_event, 'reason', 'retries_ran_out'));
  end if;
end;
$$;

create function portal.prune_security_alerts()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_alerts integer;
  v_ledger integer;
begin
  delete from portal.security_alert_outbox o
   where o.status = 'dead' and o.created_at < now() - interval '30 days';
  get diagnostics v_alerts = row_count;

  delete from portal.mfa_factor_ledger l
   where l.unenrolled_at < now() - interval '24 months'
      or (l.first_verified_at is null and l.enrolled_at < now() - interval '30 days');
  get diagnostics v_ledger = row_count;

  return v_alerts + v_ledger;
end;
$$;

revoke all on function
  portal.queue_security_alert(uuid, text, text, text),
  portal.on_auth_mfa_audit(),
  portal.reconcile_mfa_factor_ledger(),
  portal.security_alerts_due(),
  portal.claim_security_alerts(int),
  portal.finish_security_alert(uuid, boolean, boolean),
  portal.prune_security_alerts()
from public, anon, authenticated, service_role;
grant execute on function
  portal.reconcile_mfa_factor_ledger(),
  portal.security_alerts_due(),
  portal.claim_security_alerts(int),
  portal.finish_security_alert(uuid, boolean, boolean),
  portal.prune_security_alerts()
to service_role;

-- 8 ---------------------------------------------------------------------------
alter table public.sensitive_access_log add column session_id uuid;

create or replace function portal.begin_sensitive_unlock_attempt(p_folder uuid)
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

  insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name, session_id)
  select me, p.full_name, 'unlock_attempt', portal.current_unlock(p_folder), f.id, f.name, portal.current_session_id()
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
            and s.session_id = l.session_id
            and s.at >= l.at
            and s.at < l.at + interval '2 minutes'
        )
    ) < 5;
  get diagnostics inserted = row_count;
  return inserted > 0;
end
$$;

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
    insert into public.sensitive_access_log (actor_id, actor_name, kind, folder_id, folder_name, session_id)
    select p.id, p.full_name, 'unlock_refused', f.id, f.name, p_session
    from public.profiles p, public.folders f
    where p.id = p_profile and f.id = p_folder;
    return null;
  end if;

  insert into public.sensitive_unlocks (profile_id, session_id, folder_id)
  values (p_profile, p_session, p_folder)
  returning id into unlock_id;

  insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name, session_id)
  select p.id, p.full_name, 'unlock', unlock_id, f.id, f.name, p_session
  from public.profiles p, public.folders f
  where p.id = p_profile and f.id = p_folder;

  return unlock_id;
end
$$;

-- 9 ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('portal-mfa-reconcile', '40 8 * * *', 'select portal.reconcile_mfa_factor_ledger()');
    perform cron.schedule('portal-prune-security-alerts', '45 8 * * *', 'select portal.prune_security_alerts()');
  else
    raise warning 'pg_cron is not available here; portal-mfa-reconcile and portal-prune-security-alerts were not scheduled';
  end if;
end
$$;
