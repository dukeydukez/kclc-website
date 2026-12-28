-- KCLC staff portal: Super Admin "View as", part 4 (security review fixes,
-- December 28, 2026; report .superpowers/sdd/2026-12-27-portal-view-as/security-review.md).
--
-- 1. portal.viewer_id() also needs the real caller still at two-step (aal2)
--    and their sign-in session still present in auth.sessions (not revoked,
--    not past not_after). Before this, a session that dropped to aal1 (factor
--    removed or reset) or was revoked elsewhere kept the view live until the
--    row's 30 minutes ran out (review M1 and L1).
-- 2. portal.my_view_state() reports those cases as view_lapsed = 'access', so
--    the app ends the view the same way it does on demotion.
-- 3. portal.start_view_as() refuses a target who is a Super Admin (22023,
--    the same refusal as an unapproved target or self). Dwayne's call,
--    December 28, 2026. viewer_id() also stops viewing a target who becomes
--    a Super Admin mid-view (re-review R3), reported as view_lapsed 'access'.
-- 4. Two-step is read from the sign-in session as well as the token
--    (re-review R2): auth.sessions.aal must be aal2. A token keeps its aal
--    claim until it expires (up to an hour), but Supabase Auth updates the
--    session row when two-step changes, so a reset ends viewing at once.
--    start_view_as checks the same.
--
-- Signatures and grants are unchanged, so create or replace keeps the
-- privileges set in 20261227000100.

-- 1 ---------------------------------------------------------------------------
create or replace function portal.viewer_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select v.target_id
       from portal.view_as_sessions v
       join public.profiles a on a.id = v.admin_id
      join public.profiles t on t.id = v.target_id
      where v.session_id = portal.current_session_id()
        and v.admin_id = (select auth.uid())
        and v.expires_at > now()
        and a.status = 'approved' and a.church_role = 'super_admin'
        and t.church_role <> 'super_admin'
        and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
        and exists (
          select 1 from auth.sessions s
          where s.id = v.session_id
            and s.user_id = v.admin_id
            and s.aal::text = 'aal2'
            and (s.not_after is null or s.not_after > now())
        )),
    (select auth.uid()))
$$;

-- 2 ---------------------------------------------------------------------------
create or replace function portal.my_view_state()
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
           when coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then 'access'
           when not exists (
             select 1 from auth.sessions s
             where s.id = v.session_id
               and s.user_id = p.id
               and s.aal::text = 'aal2'
               and (s.not_after is null or s.not_after > now())
           ) then 'access'
           when exists (
             select 1 from public.profiles vt
             where vt.id = v.target_id and vt.church_role = 'super_admin'
           ) then 'access'
         end
  from public.profiles p
  cross join lateral (select portal.viewer_id() as id) w
  left join public.profiles t on t.id = w.id and w.id is distinct from p.id
  left join portal.view_as_sessions v
    on v.session_id = portal.current_session_id() and v.admin_id = p.id
  where p.id = (select auth.uid())
$$;

-- 3 ---------------------------------------------------------------------------
create or replace function portal.start_view_as(p_target uuid)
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
       select 1 from auth.sessions s
       where s.id = session and s.user_id = caller and s.aal::text = 'aal2'
         and (s.not_after is null or s.not_after > now())
     )
     or not exists (
       select 1 from public.profiles p
       where p.id = caller and p.status = 'approved' and p.church_role = 'super_admin'
     ) then
    raise exception 'view as needs an approved super admin signed in with two-step'
      using errcode = '42501';
  end if;

  if p_target is null
     or p_target = caller
     or not exists (
       select 1 from public.profiles p
       where p.id = p_target and p.status = 'approved' and p.church_role <> 'super_admin'
     ) then
    raise exception 'view as needs another approved person who is not a super admin'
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
