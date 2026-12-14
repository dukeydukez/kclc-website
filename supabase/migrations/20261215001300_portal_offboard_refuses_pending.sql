-- KCLC staff portal (Phase 2): offboarding refuses pending applicants.
--
-- A pending applicant has no access to remove: they're declined on Approvals,
-- not offboarded. portal.offboard_person now raises 42501 ("pending applicants
-- cannot be offboarded") for one, before anything is written, so no status,
-- membership, event or audit change happens. The app checks first and shows
-- its own copy; this is the database's half. The function is otherwise the
-- one in 20261215000500, unchanged. The grants are restated at the end, as in
-- 000500, so the function's access doesn't rest on create or replace keeping it.
--
-- The app matches the message text exactly, not just the code: the raise text
-- must equal PENDING_OFFBOARD_DB_MESSAGE in src/lib/portal/admin/schema.ts (used by
-- src/lib/portal/admin/offboard.ts). src/test/pg/offboarding.test.ts pins it.

create or replace function portal.offboard_person(p_profile uuid, p_successor uuid default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  toronto_today date := (now() at time zone 'America/Toronto')::date;
  was_status public.account_status;
  saved_claims text;
  saved_sub text;
  successor_leadership boolean := false;
  successor_ministries uuid[] := '{}';
  removed jsonb;
  lead_of uuid[];
  leaderless jsonb;
  reassigned jsonb;
  unowned jsonb;
  detail jsonb;
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'only an admin with two-step sign-in can offboard someone' using errcode = '42501';
  end if;
  if p_profile is null then
    raise exception 'say who to offboard' using errcode = '22023';
  end if;
  if p_profile = caller then
    raise exception 'you can''t offboard yourself' using errcode = '42501';
  end if;

  select p.status into was_status from public.profiles p where p.id = p_profile for update;
  if not found then
    raise exception 'no such person' using errcode = '22023';
  end if;
  if was_status = 'pending' then
    raise exception 'pending applicants cannot be offboarded' using errcode = '42501';
  end if;

  -- Successor eligibility, read through the Phase 1 helpers as the successor.
  -- The helpers read auth.uid() from the request claims, so swap them for the
  -- successor, ask, and put the caller's back before anything is written. If
  -- the swap doesn't read back as the successor, they stay ineligible. The
  -- caller's claims go back on every path, errors included.
  if p_successor is not null and p_successor <> p_profile then
    saved_claims := current_setting('request.jwt.claims', true);
    saved_sub := current_setting('request.jwt.claim.sub', true);
    begin
      perform set_config('request.jwt.claims',
                         jsonb_build_object('sub', p_successor, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', '', true);

      -- Mismatch branch: if auth.uid() doesn't read back as the successor,
      -- nothing is read, successor_leadership stays false and
      -- successor_ministries stays empty, so the handover fails closed (no
      -- successor eligibility, nothing handed to them). It has no test on purpose:
      -- auth.uid() reads the claims set two lines up, so reaching this branch
      -- would mean breaking the auth stub itself, which would test the stub,
      -- not this function.
      if (select auth.uid()) is not distinct from p_successor then
        successor_leadership := portal.is_leadership();
        select coalesce(array_agg(m.id), '{}') into successor_ministries
        from public.ministries m
        where portal.is_member(m.id);
      end if;
    exception when others then
      perform set_config('request.jwt.claims', coalesce(saved_claims, ''), true);
      perform set_config('request.jwt.claim.sub', coalesce(saved_sub, ''), true);
      raise;
    end;
    perform set_config('request.jwt.claims', coalesce(saved_claims, ''), true);
    perform set_config('request.jwt.claim.sub', coalesce(saved_sub, ''), true);
  end if;

  -- 1
  if was_status <> 'suspended' then
    update public.profiles set status = 'suspended' where id = p_profile;
  end if;

  -- 2
  with gone as (
    delete from public.ministry_members mm
    where mm.profile_id = p_profile
    returning mm.ministry_id, mm.role
  )
  select coalesce(jsonb_agg(jsonb_build_object('ministry_id', g.ministry_id, 'role', g.role)
                            order by g.ministry_id), '[]'::jsonb),
         coalesce(array_agg(g.ministry_id) filter (where g.role = 'lead'), '{}')
    into removed, lead_of
  from gone g;

  select coalesce(jsonb_agg(to_jsonb(x.id) order by x.id), '[]'::jsonb) into leaderless
  from unnest(lead_of) as x (id)
  where not exists (
    select 1
    from public.ministry_members mm
    join public.profiles p on p.id = mm.profile_id
    where mm.ministry_id = x.id and mm.role = 'lead' and p.status = 'approved'
  );

  -- 3
  with moved as (
    update public.events e
       set owner_id = case
             when successor_leadership or e.ministry_id = any (successor_ministries) then p_successor
           end
     where e.owner_id = p_profile
       and (e.starts_at > now()
            or (e.recurrence <> 'none'
                and (e.recurrence_until is null or e.recurrence_until >= toronto_today)))
    returning e.id, e.owner_id
  )
  select coalesce(jsonb_agg(to_jsonb(m.id) order by m.id) filter (where m.owner_id is not null), '[]'::jsonb),
         coalesce(jsonb_agg(to_jsonb(m.id) order by m.id) filter (where m.owner_id is null), '[]'::jsonb)
    into reassigned, unowned
  from moved m;

  -- 4
  detail := jsonb_build_object(
    'successor', case when jsonb_array_length(reassigned) > 0 then p_successor end,
    'memberships_removed', removed,
    'ministries_without_lead', leaderless,
    'events_reassigned', reassigned,
    'events_unowned', unowned,
    'already_suspended', was_status = 'suspended'
  );

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values (caller, 'profile.offboard', 'profile', p_profile, detail);

  -- 5
  return detail;
end
$$;

revoke all on function portal.offboard_person(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function portal.offboard_person(uuid, uuid) to authenticated, service_role;
