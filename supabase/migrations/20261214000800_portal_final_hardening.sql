-- KCLC staff portal: final hardening from the pre-launch security review.
--
-- 1. Two-step dates (M1). An admin or leadership row with no date is treated
--    as due now, existing ones are backfilled to today, and a check constraint
--    keeps every writer (service role and the SQL editor included) from
--    creating another. Bootstrap: create the first admin with
--    mfa_required_from = current_date and enrol TOTP straight away.
-- 2. The `portal` schema IS exposed through the Data API (the app calls
--    .schema("portal").rpc(...)), so the comment in 0100 that says otherwise
--    is wrong. Every function granted to `authenticated` is callable over
--    HTTP by any signed-in user, pending people included. blackout_label and
--    file_row_exists now answer only approved callers (L1).
-- 3. Events (L2, L3). API callers below leadership always own what they
--    create, can only hand ownership on as the ministry's lead, and keep edit
--    rights on their own events only while they're in the ministry. The
--    blackout check runs whenever the schedule changes and covers every
--    weekly or monthly repeat up to recurrence_until, capped at two years
--    from the first occurrence (the app caps repeats at 18 months).
-- 4. full_name changes are audited (L4).
-- 5. Other people's security and housekeeping columns are no longer readable
--    (L5). The caller's own preferences come from portal.my_access(); admin
--    screens read the rest through portal.admin_profile_facts().
-- 6. portal.record_upload(): a durable 50-an-hour upload limit (L8).

-- 1 ---------------------------------------------------------------------------
create or replace function portal.mfa_satisfied()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    or not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.status = 'approved'
        and p.church_role in ('admin', 'leadership')
        and coalesce(p.mfa_required_from, '-infinity'::date)
            <= (now() at time zone 'America/Toronto')::date
    )
$$;

update public.profiles
   set mfa_required_from = (now() at time zone 'America/Toronto')::date
 where church_role in ('admin', 'leadership')
   and mfa_required_from is null;

alter table public.profiles
  add constraint profiles_privileged_mfa_date
  check (church_role not in ('admin', 'leadership') or mfa_required_from is not null);

-- 2 ---------------------------------------------------------------------------
create or replace function portal.blackout_label(starts timestamptz, ends timestamptz)
returns text
language sql stable security definer
set search_path = ''
as $$
  select k.label
  from public.key_dates k
  where portal.is_approved()
    and k.is_blackout
    and k.date between (starts at time zone 'America/Toronto')::date
                   and ((ends at time zone 'America/Toronto') - interval '1 microsecond')::date
  order by k.date, k.label
  limit 1
$$;

create or replace function portal.file_row_exists(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_approved()
     and exists (select 1 from public.files f where f.storage_path = path)
$$;

-- 3 ---------------------------------------------------------------------------
-- Label of the first blackout any occurrence of a series covers, or null.
-- Repeats keep the Toronto wall-clock start and length, like the app's
-- expandOccurrences(); a monthly repeat skips months without that day.
create function portal.series_blackout_label(
  starts timestamptz,
  ends timestamptz,
  recurrence public.event_recurrence,
  until date
)
returns text
language sql stable security definer
set search_path = ''
as $$
  with base as (
    select (starts at time zone 'America/Toronto') as local_start,
           (ends at time zone 'America/Toronto') - (starts at time zone 'America/Toronto') as length
  ),
  bounds as (
    select local_start, length,
           least(coalesce(until, 'infinity'::date), (local_start + interval '2 years')::date) as last_day
    from base
  ),
  repeats as (
    select b.local_start + make_interval(weeks => k) as local_start, b.length, b.last_day
    from bounds b, generate_series(0, 105) k
    where recurrence = 'weekly'
    union all
    select b.local_start + make_interval(months => k), b.length, b.last_day
    from bounds b, generate_series(0, 24) k
    where recurrence = 'monthly'
      and extract(day from b.local_start + make_interval(months => k)) = extract(day from b.local_start)
    union all
    select b.local_start, b.length, b.last_day
    from bounds b
    where recurrence = 'none'
  )
  select l.label
  from repeats r
  cross join lateral (
    select portal.blackout_label(
             r.local_start at time zone 'America/Toronto',
             (r.local_start + r.length) at time zone 'America/Toronto') as label
  ) l
  where (recurrence = 'none' or r.local_start::date <= r.last_day)
    and l.label is not null
  order by r.local_start
  limit 1
$$;

-- The 0300 rules plus: owner_id for non-privileged API callers, and the
-- series-wide blackout check on any schedule change.
create or replace function portal.guard_event()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  privileged boolean := not api or portal.is_leadership();
  actor uuid := (select auth.uid());
  schedule_changed boolean;
  label text;
begin
  if tg_op = 'INSERT' then
    if api then
      new.created_by := actor;
      new.created_at := now();
      new.approved_by := null;
      new.approved_at := null;
    end if;
    if not privileged then
      new.owner_id := new.created_by;
    else
      new.owner_id := coalesce(new.owner_id, new.created_by);
    end if;
    new.updated_at := now();

    if not privileged and new.visibility = 'public' then
      raise exception 'only leadership can make an event public' using errcode = '42501';
    end if;

    if not privileged then
      new.status := 'proposed';
    elsif new.status in ('confirmed', 'declined') and api then
      new.approved_by := actor;
      new.approved_at := now();
    end if;

    schedule_changed := true;
  else
    if api and (new.created_by is distinct from old.created_by
                or new.created_at is distinct from old.created_at
                or new.approved_by is distinct from old.approved_by
                or new.approved_at is distinct from old.approved_at) then
      raise exception 'event creator and approval fields are read-only' using errcode = '42501';
    end if;

    if not privileged
       and new.owner_id is distinct from old.owner_id
       and not portal.is_lead(old.ministry_id) then
      raise exception 'only the ministry lead or leadership can change an event''s owner' using errcode = '42501';
    end if;

    if not privileged
       and new.ministry_id is distinct from old.ministry_id
       and not portal.is_member(new.ministry_id) then
      raise exception 'you are not a member of that ministry' using errcode = '42501';
    end if;

    if not privileged
       and new.visibility = 'public'
       and new.visibility is distinct from old.visibility then
      raise exception 'only leadership can make an event public' using errcode = '42501';
    end if;

    -- Re-approval and the blackout check both key on the whole schedule
    -- (times, all-day, recurrence), the place and the ministry.
    schedule_changed := new.starts_at is distinct from old.starts_at
                        or new.ends_at is distinct from old.ends_at
                        or new.all_day is distinct from old.all_day
                        or new.recurrence is distinct from old.recurrence
                        or new.recurrence_until is distinct from old.recurrence_until
                        or new.location_id is distinct from old.location_id
                        or new.ministry_id is distinct from old.ministry_id;

    if new.status is distinct from old.status then
      if new.status in ('confirmed', 'declined') then
        if not privileged then
          raise exception 'only leadership can confirm or decline events' using errcode = '42501';
        end if;
        new.approved_by := coalesce(actor, new.approved_by);
        new.approved_at := now();
      else
        new.approved_by := null;
        new.approved_at := null;
      end if;
    elsif new.status = 'confirmed' and not privileged and schedule_changed then
      new.status := 'proposed';
      new.approved_by := null;
      new.approved_at := null;
    end if;

    new.updated_at := now();
  end if;

  if schedule_changed and not privileged then
    label := portal.series_blackout_label(new.starts_at, new.ends_at, new.recurrence, new.recurrence_until);
    if label is not null then
      raise exception 'This date is reserved: %', label using errcode = '23514';
    end if;
  end if;

  return new;
end
$$;

-- A creator keeps edit rights only while they're in the event's ministry.
drop policy events_update on public.events;
create policy events_update on public.events
  for update to authenticated
  using (
    (
      portal.is_lead(ministry_id)
      or (created_by = (select auth.uid()) and portal.is_member(ministry_id))
      or (select portal.is_leadership())
    )
    and (visibility <> 'leadership' or (select portal.is_leadership()))
  )
  with check (
    portal.is_lead(ministry_id)
    or (created_by = (select auth.uid()) and portal.is_member(ministry_id))
    or (select portal.is_leadership())
  );

-- 4 ---------------------------------------------------------------------------
create or replace function portal.audit_profile_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if new.status is distinct from old.status then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'profile.status', 'profile', new.id,
            jsonb_build_object('from', old.status, 'to', new.status));
  end if;

  if new.church_role is distinct from old.church_role then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'profile.church_role', 'profile', new.id,
            jsonb_build_object('from', old.church_role, 'to', new.church_role));
  end if;

  if new.mfa_required_from is distinct from old.mfa_required_from then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'profile.mfa_required_from', 'profile', new.id,
            jsonb_build_object('from', old.mfa_required_from, 'to', new.mfa_required_from));
  end if;

  if new.full_name is distinct from old.full_name then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'profile.full_name', 'profile', new.id,
            jsonb_build_object('from', old.full_name, 'to', new.full_name));
  end if;

  return new;
end
$$;

drop trigger audit_profile_change on public.profiles;
create trigger audit_profile_change
  after update of status, church_role, mfa_required_from, full_name on public.profiles
  for each row execute function portal.audit_profile_change();

-- 5 ---------------------------------------------------------------------------
revoke select (
  requested_ministries, email_confirmed, mfa_required_from, keep_signed_in_default,
  email_announcements, approved_by, approved_at, created_at
) on public.profiles from authenticated;

-- my_access gains the caller's own email preference (the account page).
drop function portal.my_access();
create function portal.my_access()
returns table (
  status public.account_status,
  church_role public.church_role,
  mfa_required_from date,
  email_announcements boolean
)
language sql stable security definer
set search_path = ''
as $$
  select p.status, p.church_role, p.mfa_required_from, p.email_announcements
  from public.profiles p
  where p.id = (select auth.uid())
$$;

-- What the admin screens need beyond the shared columns. No rows unless the
-- caller passes portal.can_administer().
create function portal.admin_profile_facts(p_profile uuid default null)
returns table (
  id uuid,
  requested_ministries text[],
  email_confirmed boolean,
  mfa_required_from date,
  approved_at timestamptz,
  created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.requested_ministries, p.email_confirmed, p.mfa_required_from, p.approved_at, p.created_at
  from public.profiles p
  where portal.can_administer()
    and (p_profile is null or p.id = p_profile)
$$;

-- 6 ---------------------------------------------------------------------------
create table portal.upload_log (
  id bigint generated always as identity primary key,
  uploader_id uuid not null references public.profiles (id) on delete cascade,
  uploaded_at timestamptz not null default now()
);

create index upload_log_uploader_idx on portal.upload_log (uploader_id, uploaded_at desc);

alter table portal.upload_log enable row level security;
revoke all on portal.upload_log from public, anon, authenticated;
grant select, delete on portal.upload_log to service_role;

-- True, and one row logged, when the caller is approved, past the two-factor
-- gate and has started fewer than 50 uploads in the last hour. A row is
-- written before the signed URL, so an upload that then fails still counts.
create function portal.record_upload()
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  recent integer;
begin
  if me is null or not portal.is_approved() or not portal.mfa_satisfied() then
    return false;
  end if;

  -- Serializes one uploader's calls until commit (READ COMMITTED, as record_contact).
  perform pg_advisory_xact_lock(hashtext('portal.upload_log:' || me::text));

  select count(*) into recent
  from portal.upload_log l
  where l.uploader_id = me and l.uploaded_at > now() - interval '1 hour';
  if recent >= 50 then
    return false;
  end if;

  insert into portal.upload_log (uploader_id) values (me);
  return true;
end
$$;

create or replace function portal.prune_logs()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  delete from portal.contact_log where sent_at < now() - interval '1 day';
  delete from portal.announcement_log where sent_at < now() - interval '2 days';
  delete from portal.upload_log where uploaded_at < now() - interval '1 day';
end
$$;

-- Privileges: revoke first, then grant only what callers need.
revoke all on function
  portal.series_blackout_label(timestamptz, timestamptz, public.event_recurrence, date),
  portal.my_access(),
  portal.admin_profile_facts(uuid),
  portal.record_upload(),
  portal.prune_logs()
from public, anon, authenticated;
-- guard_event runs as the caller, so the series check must be executable by
-- authenticated; it answers only approved callers (through blackout_label).
grant execute on function
  portal.series_blackout_label(timestamptz, timestamptz, public.event_recurrence, date),
  portal.my_access(),
  portal.admin_profile_facts(uuid),
  portal.record_upload()
to authenticated, service_role;
grant execute on function portal.prune_logs() to service_role;
