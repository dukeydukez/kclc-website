-- KCLC staff portal: calendar (locations, events, key dates, personal feeds).
--
-- Access model
--   * Every approved person reads events, except `leadership` visibility, which
--     leadership and admins read. Locations and key dates are read by everyone
--     approved; admins manage both (admins mark church-wide dates).
--   * Ministry members propose events for their own ministries. Leadership and
--     admins create events anywhere, including church-wide (ministry_id null).
--   * Approval: below leadership an event is always `proposed`. Only leadership
--     or above confirms or declines, which stamps approved_by/approved_at. When
--     someone below leadership changes a confirmed event's when (times, all-day,
--     recurrence), where (location) or ministry, it goes back to `proposed`.
--   * Only leadership or above sets visibility `public`. Lead-level update and
--     delete never reach `leadership` visibility events.
--   * Blackouts: an event below leadership may not cover a key date marked
--     is_blackout, judged on America/Toronto calendar days. Only the first
--     occurrence of a recurring series is checked here; later occurrences are
--     expanded and checked in the app (Task 9).
--   * created_by is always the caller; nobody edits created_by, created_at or
--     the approval stamps directly through the API.
--   * calendar_feeds rows belong to one profile: only that person reads, creates
--     and changes theirs. The client never chooses a token: column grants allow
--     insert of (profile_id, ministry_ids) and update of ministry_ids only, and
--     portal.rotate_calendar_feed() issues a new one. Admins revoke feeds with
--     portal.revoke_calendar_feed().
--     The token is 32 random bytes from pgcrypto, base64url without padding
--     (43 characters). The .ics route (Task 11) reads it with the service role
--     and must still check the owner is approved.
--   * Every table carries the restrictive portal.mfa_satisfied() gate.

-- Hosted Supabase already has pgcrypto in `extensions`; this is a no-op there.
create extension if not exists pgcrypto with schema extensions;

-- Enums ----------------------------------------------------------------------
create type public.event_status as enum ('proposed', 'confirmed', 'declined');
create type public.event_visibility as enum ('staff', 'leadership', 'public');
create type public.event_recurrence as enum ('none', 'weekly', 'monthly');
create type public.support_team as enum ('operations', 'events', 'media', 'administration');

-- Tables ---------------------------------------------------------------------
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 120),
  bookable boolean not null default false
);

create table public.key_dates (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  label text not null check (char_length(label) between 1 and 200),
  is_blackout boolean not null default false,
  unique (date, label)
);

create index key_dates_blackout_idx on public.key_dates (date) where is_blackout;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  notes text check (char_length(notes) <= 5000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  recurrence public.event_recurrence not null default 'none',
  recurrence_until date,
  location_id uuid references public.locations (id) on delete restrict,
  ministry_id uuid references public.ministries (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  priority public.manifest_priority,
  support_teams public.support_team[] not null default '{}',
  status public.event_status not null default 'proposed',
  visibility public.event_visibility not null default 'staff',
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (recurrence <> 'none' or recurrence_until is null)
);

create index events_starts_at_idx on public.events (starts_at);
create index events_ministry_idx on public.events (ministry_id, starts_at);
create index events_location_idx on public.events (location_id, starts_at) where location_id is not null;

-- Helpers --------------------------------------------------------------------

-- 32 random bytes as unpadded base64url: always 43 characters.
create function portal.new_feed_token()
returns text
language sql volatile security definer
set search_path = ''
as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_')
$$;

create table public.calendar_feeds (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  token text not null unique default portal.new_feed_token()
    check (char_length(token) >= 43 and token ~ '^[A-Za-z0-9_-]+$'),
  ministry_ids uuid[],
  created_at timestamptz not null default now()
);

-- Label of the first blackout key date covered by [starts, ends), on Toronto
-- calendar days, or null. An event ending exactly at local midnight doesn't
-- cover the day that midnight starts. Definer: key_dates reads must not depend
-- on the caller's RLS.
create function portal.blackout_label(starts timestamptz, ends timestamptz)
returns text
language sql stable security definer
set search_path = ''
as $$
  select k.label
  from public.key_dates k
  where k.is_blackout
    and k.date between (starts at time zone 'America/Toronto')::date
                   and ((ends at time zone 'America/Toronto') - interval '1 microsecond')::date
  order by k.date, k.label
  limit 1
$$;

-- Triggers -------------------------------------------------------------------

-- Approval, anti-forgery and blackout rules. Runs as the caller (no security
-- definer) so current_user tells API roles apart from trusted writers
-- (service_role, migrations); privileged reads go through definer helpers.
create function portal.guard_event()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  privileged boolean := not api or portal.is_leadership();
  actor uuid := (select auth.uid());
  times_moved boolean;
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
    new.owner_id := coalesce(new.owner_id, new.created_by);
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

    times_moved := true;
  else
    if api and (new.created_by is distinct from old.created_by
                or new.created_at is distinct from old.created_at
                or new.approved_by is distinct from old.approved_by
                or new.approved_at is distinct from old.approved_at) then
      raise exception 'event creator and approval fields are read-only' using errcode = '42501';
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

    -- Blackouts key on the first occurrence's times; re-approval keys on the
    -- whole schedule (times, all-day, recurrence), the place and the ministry.
    times_moved := new.starts_at is distinct from old.starts_at
                   or new.ends_at is distinct from old.ends_at;
    schedule_changed := times_moved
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

  if times_moved and not privileged then
    label := portal.blackout_label(new.starts_at, new.ends_at);
    if label is not null then
      raise exception 'This date is reserved: %', label using errcode = '23514';
    end if;
  end if;

  return new;
end
$$;

create trigger guard_event
  before insert or update on public.events
  for each row execute function portal.guard_event();

-- Admins revoke someone's feed when offboarding without being able to read it.
create function portal.revoke_calendar_feed(p_profile uuid)
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  if not (portal.is_admin() and portal.mfa_satisfied()) then
    raise exception 'only an admin can revoke a calendar feed' using errcode = '42501';
  end if;

  delete from public.calendar_feeds where profile_id = p_profile;
  get diagnostics removed = row_count;

  if removed > 0 then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values ((select auth.uid()), 'calendar_feed.revoke', 'profile', p_profile, '{}'::jsonb);
  end if;
  return removed > 0;
end
$$;

-- The caller's own feed gets a fresh token; returns it. The only way a token
-- changes through the API (no column UPDATE on token for authenticated).
create function portal.rotate_calendar_feed()
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  fresh text;
begin
  update public.calendar_feeds f
     set token = portal.new_feed_token()
   where f.profile_id = (select auth.uid())
     and portal.is_approved()
     and portal.mfa_satisfied()
  returning f.token into fresh;

  if fresh is null then
    raise exception 'no calendar feed to rotate' using errcode = 'P0002';
  end if;
  return fresh;
end
$$;

-- Function privileges --------------------------------------------------------
revoke all on function
  portal.new_feed_token(),
  portal.blackout_label(timestamptz, timestamptz),
  portal.guard_event(),
  portal.revoke_calendar_feed(uuid),
  portal.rotate_calendar_feed()
from public, anon, authenticated;
-- new_feed_token stays executable: the token column default runs as the caller.
grant execute on function
  portal.new_feed_token(),
  portal.blackout_label(timestamptz, timestamptz),
  portal.revoke_calendar_feed(uuid),
  portal.rotate_calendar_feed()
to authenticated, service_role;

-- Table privileges -----------------------------------------------------------
revoke all on public.locations, public.key_dates, public.events, public.calendar_feeds
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.locations, public.key_dates, public.events
  to authenticated;
-- calendar_feeds: the token is always generated in the database.
grant select, delete on public.calendar_feeds to authenticated;
grant insert (profile_id, ministry_ids) on public.calendar_feeds to authenticated;
grant update (ministry_ids) on public.calendar_feeds to authenticated;
grant all on public.locations, public.key_dates, public.events, public.calendar_feeds
  to service_role;

-- Row level security ---------------------------------------------------------
alter table public.locations enable row level security;
alter table public.key_dates enable row level security;
alter table public.events enable row level security;
alter table public.calendar_feeds enable row level security;

create policy locations_mfa_gate on public.locations as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy key_dates_mfa_gate on public.key_dates as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy events_mfa_gate on public.events as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy calendar_feeds_mfa_gate on public.calendar_feeds as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

-- locations: read by approved people; managed by admins.
create policy locations_select on public.locations
  for select to authenticated
  using ((select portal.is_approved()));

create policy locations_admin_write on public.locations
  for all to authenticated
  using ((select portal.is_admin()))
  with check ((select portal.is_admin()));

-- key_dates: read by approved people; managed by admins.
create policy key_dates_select on public.key_dates
  for select to authenticated
  using ((select portal.is_approved()));

create policy key_dates_admin_write on public.key_dates
  for all to authenticated
  using ((select portal.is_admin()))
  with check ((select portal.is_admin()));

-- events
create policy events_select on public.events
  for select to authenticated
  using (
    (select portal.is_approved())
    and (visibility <> 'leadership' or (select portal.is_leadership()))
  );

create policy events_insert on public.events
  for insert to authenticated
  with check (portal.is_member(ministry_id) or (select portal.is_leadership()));

create policy events_update on public.events
  for update to authenticated
  using (
    (
      portal.is_lead(ministry_id)
      or (created_by = (select auth.uid()) and (select portal.is_approved()))
      or (select portal.is_leadership())
    )
    and (visibility <> 'leadership' or (select portal.is_leadership()))
  )
  with check (
    portal.is_lead(ministry_id)
    or (created_by = (select auth.uid()) and (select portal.is_approved()))
    or (select portal.is_leadership())
  );

create policy events_delete on public.events
  for delete to authenticated
  using (
    (portal.is_lead(ministry_id) or (select portal.is_admin()))
    and (visibility <> 'leadership' or (select portal.is_leadership()))
  );

-- calendar_feeds: the owner only. Admin revocation goes through
-- portal.revoke_calendar_feed(), so no one else ever reads a token.
create policy calendar_feeds_own on public.calendar_feeds
  for all to authenticated
  using (profile_id = (select auth.uid()) and (select portal.is_approved()))
  with check (profile_id = (select auth.uid()) and (select portal.is_approved()));

-- Seed -----------------------------------------------------------------------
insert into public.locations (name, bookable) values
  ('Main church area', true),
  ('Off-site', false),
  ('Online', false)
on conflict (name) do nothing;

insert into public.key_dates (date, label, is_blackout) values
  ('2027-01-31', 'All-staff meeting (proposed)', true),
  ('2027-04-25', 'All-staff meeting (proposed)', true),
  ('2027-07-25', 'All-staff meeting (proposed)', true),
  ('2027-10-31', 'All-staff meeting (proposed)', true)
on conflict (date, label) do nothing;
