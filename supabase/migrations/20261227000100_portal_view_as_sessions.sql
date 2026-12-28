-- KCLC staff portal: Super Admin "View as", part 1 (the session and who reads
-- are for). Spec: docs/superpowers/specs/2026-12-27-portal-view-as-design.md,
-- sections 1, 2 and 8. Later migrations switch the read paths to
-- portal.viewer_id() and refuse writes while viewing; this one only adds the
-- state and the functions that start and end it.
--
-- 1. portal.view_as_sessions: one row per Super Admin session
--    (portal.current_session_id()) naming the person being viewed. RLS on, no
--    policies, no grants to any API role: it is read and written only by the
--    security definer functions below.
-- 2. portal.viewer_id(): the spec's section 2 SQL verbatim. The target while
--    this session has a live row and the real caller (auth.uid()) is still an
--    approved super_admin; otherwise auth.uid(). The Super Admin check runs on
--    every call, so demotion or suspension ends viewing on the next request,
--    and a different session of the same admin, or another admin holding the
--    same session id, never matches. portal.is_viewing() is
--    viewer_id() is distinct from auth.uid().
-- 3. portal.start_view_as(target) returns the new expires_at
--    (now() + 30 minutes, set on every start). The real caller must be an
--    approved super_admin, at aal2, with a session id (42501 otherwise); the
--    target must be another approved person (22023 for null, unknown, not
--    approved or self). One target per session: the row is upserted on
--    session_id. Audit actions use dotted names like the rest of the log:
--    'view_as.start' and 'view_as.end', target_type 'profile', target_id the
--    person viewed. If the session's row already existed, its viewing is
--    closed first: 'view_as.end' {"reason":"expired"} when it had lapsed by
--    time, {"reason":"switch"} when it named a different target (a same-target
--    restart just extends). That close is decided under the row lock, so a
--    switch or lapse is logged as an end before the new start. It is not a
--    strict one-end-per-start pairing: two concurrent first starts in one
--    session find no row to lock, and the later upsert replaces the earlier
--    target with no end logged for it; a same-target restart logs a second
--    start for the same viewing. Read the log as starts and ends per session,
--    not as matched pairs.
--    portal.end_view_as(reason default 'exit') deletes this session's row for
--    admin_id = auth.uid() whatever its expiry, logs 'view_as.end' with the
--    reason only when a row was deleted, and returns whether one was. It does
--    not require Super Admin, so a demoted admin can still clean up. Reasons:
--    exit, switch, sign_out, idle, expired, access (22023 otherwise).
-- 4. portal.my_view_state(): the real caller's status, church_role,
--    mfa_required_from, details_answered_at and sensitive_member (built like
--    portal.my_access() in 20261225000100, on auth.uid()), plus who they are
--    viewing as (id, name, role, non-archived ministry names sorted, whether a
--    verified two-step factor exists) and view_expires_at, set only while
--    viewer_id() names someone else. view_lapsed tells the app why a row it
--    still holds stopped counting: 'expired' (past expires_at) or 'access'
--    (live row, caller no longer an approved super_admin); null otherwise.
-- 5. portal.prune_logs(): the 20261222000100 body, plus expired
--    view_as_sessions rows are deleted and each logged as 'view_as.end'
--    {"reason":"expired"} with the admin as actor. Same signature, so the
--    daily pg_cron job (20261222000900) picks it up unchanged.

-- 1 ---------------------------------------------------------------------------
create table portal.view_as_sessions (
  session_id uuid primary key,
  admin_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index view_as_sessions_admin_idx on portal.view_as_sessions (admin_id);
create index view_as_sessions_target_idx on portal.view_as_sessions (target_id);

alter table portal.view_as_sessions enable row level security;
revoke all on portal.view_as_sessions from public, anon, authenticated, service_role;

-- 2 ---------------------------------------------------------------------------
create function portal.viewer_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select v.target_id
       from portal.view_as_sessions v
       join public.profiles a on a.id = v.admin_id
      where v.session_id = portal.current_session_id()
        and v.admin_id = (select auth.uid())
        and v.expires_at > now()
        and a.status = 'approved' and a.church_role = 'super_admin'),
    (select auth.uid()))
$$;

create function portal.is_viewing()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.viewer_id() is distinct from (select auth.uid())
$$;

-- 3 ---------------------------------------------------------------------------
create function portal.start_view_as(p_target uuid)
returns timestamptz
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  session uuid := portal.current_session_id();
  prior portal.view_as_sessions%rowtype;
  new_expiry timestamptz := now() + interval '30 minutes';
begin
  if caller is null
     or session is null
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2'
     or not exists (
       select 1 from public.profiles p
       where p.id = caller and p.status = 'approved' and p.church_role = 'super_admin'
     ) then
    raise exception 'view as needs an approved super admin signed in with two-step'
      using errcode = '42501';
  end if;

  if p_target is null
     or p_target = caller
     or not exists (select 1 from public.profiles p where p.id = p_target and p.status = 'approved') then
    raise exception 'view as needs another approved person'
      using errcode = '22023';
  end if;

  select * into prior from portal.view_as_sessions v where v.session_id = session for update;
  if found and (prior.expires_at <= now() or prior.target_id <> p_target or prior.admin_id <> caller) then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (
      prior.admin_id, 'view_as.end', 'profile', prior.target_id,
      jsonb_build_object('reason', case when prior.expires_at <= now() then 'expired' else 'switch' end)
    );
  end if;

  insert into portal.view_as_sessions as v (session_id, admin_id, target_id, started_at, expires_at)
  values (session, caller, p_target, now(), new_expiry)
  on conflict (session_id) do update
    set admin_id = excluded.admin_id,
        target_id = excluded.target_id,
        started_at = case
          when v.target_id = excluded.target_id and v.admin_id = excluded.admin_id and v.expires_at > now()
            then v.started_at
          else excluded.started_at
        end,
        expires_at = excluded.expires_at;

  insert into public.audit_log (actor_id, action, target_type, target_id)
  values (caller, 'view_as.start', 'profile', p_target);

  return new_expiry;
end
$$;

create function portal.end_view_as(p_reason text default 'exit')
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  ended integer;
begin
  if p_reason is null
     or p_reason not in ('exit', 'switch', 'sign_out', 'idle', 'expired', 'access') then
    raise exception 'unknown view as end reason' using errcode = '22023';
  end if;

  with gone as (
    delete from portal.view_as_sessions v
    where v.session_id = portal.current_session_id()
      and v.admin_id = (select auth.uid())
    returning v.admin_id, v.target_id
  )
  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  select g.admin_id, 'view_as.end', 'profile', g.target_id, jsonb_build_object('reason', p_reason)
  from gone g;
  get diagnostics ended = row_count;

  return ended > 0;
end
$$;

-- 4 ---------------------------------------------------------------------------
create function portal.my_view_state()
returns table (
  status public.account_status,
  church_role public.church_role,
  mfa_required_from date,
  details_answered_at timestamptz,
  sensitive_member boolean,
  viewing_as_id uuid,
  viewing_as_name text,
  viewing_as_role public.church_role,
  viewing_as_ministries text[],
  viewing_as_mfa_enrolled boolean,
  view_expires_at timestamptz,
  view_lapsed text
)
language sql stable security definer
set search_path = ''
as $$
  select p.status, p.church_role, p.mfa_required_from, p.details_answered_at,
         p.status = 'approved' and exists (
           select 1
           from public.ministry_members m
           join public.folders f on f.ministry_id = m.ministry_id and f.sensitive
           where m.profile_id = p.id
         ),
         t.id,
         t.full_name,
         t.church_role,
         case when t.id is not null then array(
           select mi.name
           from public.ministry_members mm
           join public.ministries mi on mi.id = mm.ministry_id
           where mm.profile_id = t.id and not mi.archived
           order by mi.name
         ) end,
         case when t.id is not null then exists (
           select 1 from auth.mfa_factors mf where mf.user_id = t.id and mf.status = 'verified'
         ) end,
         case when t.id is not null then v.expires_at end,
         case
           when v.session_id is null then null
           when v.expires_at <= now() then 'expired'
           when not (p.status = 'approved' and p.church_role = 'super_admin') then 'access'
         end
  from public.profiles p
  cross join lateral (select portal.viewer_id() as id) w
  left join public.profiles t on t.id = w.id and w.id is distinct from p.id
  left join portal.view_as_sessions v
    on v.session_id = portal.current_session_id() and v.admin_id = p.id
  where p.id = (select auth.uid())
$$;

-- 5 ---------------------------------------------------------------------------
-- The 20261222000100 deletes, plus expired view-as rows (each logged as ended).
create or replace function portal.prune_logs()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  delete from portal.contact_log where sent_at < now() - interval '1 day';
  delete from portal.announcement_log where sent_at < now() - interval '2 days';
  delete from portal.upload_log where uploaded_at < now() - interval '1 day';
  delete from portal.forum_log where posted_at < now() - interval '1 day';
  delete from portal.auth_attempt_log where attempted_at < now() - interval '1 day';

  with gone as (
    delete from portal.view_as_sessions v
    where v.expires_at < now()
    returning v.admin_id, v.target_id
  )
  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  select g.admin_id, 'view_as.end', 'profile', g.target_id, jsonb_build_object('reason', 'expired')
  from gone g;
end
$$;

-- Privileges --------------------------------------------------------------------
revoke all on function
  portal.viewer_id(),
  portal.is_viewing(),
  portal.start_view_as(uuid),
  portal.end_view_as(text),
  portal.my_view_state(),
  portal.prune_logs()
from public, anon, authenticated, service_role;

grant execute on function portal.viewer_id(), portal.is_viewing() to authenticated, service_role;
grant execute on function
  portal.start_view_as(uuid),
  portal.end_view_as(text),
  portal.my_view_state()
to authenticated;
grant execute on function portal.prune_logs() to service_role;
