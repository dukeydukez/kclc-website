-- KCLC staff portal (Phase 2): the Public option on events and the data source
-- for the public calendar on kclcministries.org.
--
-- Access model
--   * events.public_summary (up to 500 characters) is the line the website
--     shows under a public event's name. The table-level grants already cover
--     it; staff read it like any other event column through events_select.
--   * Only leadership makes an event public (0300/0800, unchanged). Leads keep
--     edit rights on their ministry's public events, but the website shows the
--     name and summary, so when someone below leadership changes either on a
--     confirmed public event that stays public, it goes back to Proposed and
--     the approval stamps clear. Taking it off the website needs no approval. Times, place and ministry already did that (0300/0800).
--   * portal.public_calendar(p_from, p_to) is for the website's server only:
--     execute is revoked from public, anon and authenticated and granted to
--     service_role. It returns confirmed public events and exactly ten
--     columns: no notes, owner, creator, approver, priority or support teams.
--     It runs as the caller (service_role bypasses RLS), so granting it to
--     anyone else by mistake would still show them nothing beyond their RLS.
--   * Window: one-off events overlapping [p_from, p_to), and repeating series
--     that start before p_to and run to or past p_from's Toronto date (or have
--     no end). p_to is capped at 400 days after p_from; the caller expands the
--     repeats, as the portal does.
--   * An archived ministry's name is null, so the website never shows it.
--   * portal.audit_public_event() writes audit_log for every website-facing
--     change: public on or off, confirmed while public, edited while public,
--     and deleted while public.

-- 1 ---------------------------------------------------------------------------
alter table public.events
  add column public_summary text check (char_length(public_summary) <= 500);

-- 2 ---------------------------------------------------------------------------
-- The 0800 body plus one rule: a website-copy change below leadership on a
-- confirmed public event needs approval again.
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


    -- Phase 2: the website shows a public event's name and summary, so a
    -- change to either below leadership sends a confirmed event back. Taking
    -- it off the website (any other visibility) doesn't need re-approval.
    if not privileged
       and old.visibility = 'public'
       and new.visibility = 'public'
       and old.status = 'confirmed'
       and new.status = 'confirmed'
       and (new.title is distinct from old.title
            or new.public_summary is distinct from old.public_summary) then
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

-- 3 ---------------------------------------------------------------------------
create function portal.public_calendar(p_from timestamptz, p_to timestamptz)
returns table (
  id uuid,
  title text,
  public_summary text,
  starts_at timestamptz,
  ends_at timestamptz,
  all_day boolean,
  recurrence public.event_recurrence,
  recurrence_until date,
  location_name text,
  ministry_name text
)
language sql stable
set search_path = ''
as $$
  with win as (
    select p_from as lo,
           least(p_to, p_from + interval '400 days') as hi,
           (p_from at time zone 'America/Toronto')::date as lo_day
  )
  select e.id, e.title, e.public_summary, e.starts_at, e.ends_at, e.all_day,
         e.recurrence, e.recurrence_until,
         l.name as location_name,
         case when m.archived then null else m.name end as ministry_name
  from win w
  join public.events e
    on e.status = 'confirmed'
   and e.visibility = 'public'
   and e.starts_at < w.hi
   and (
     (e.recurrence = 'none' and e.ends_at > w.lo)
     or (e.recurrence <> 'none' and (e.recurrence_until is null or e.recurrence_until >= w.lo_day))
   )
  left join public.locations l on l.id = e.location_id
  left join public.ministries m on m.id = e.ministry_id
  where w.lo is not null and w.hi is not null and w.hi > w.lo
  order by e.starts_at, e.id
$$;

revoke all on function portal.public_calendar(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function portal.public_calendar(timestamptz, timestamptz) to service_role;

-- 4 ---------------------------------------------------------------------------
-- Every change that touches the public website is audited, whoever makes it.
-- Runs after guard_event, so it records the row as saved (a lead's retitle
-- already sent back to Proposed shows as public_edited with that status).
--   event.public_on         an event becomes public (insert or update)
--   event.public_off        a public event stops being public
--   event.public_confirmed  a public event is confirmed
--   event.public_edited     a public event's website-facing fields change
--   event.public_deleted    a public event is deleted
-- The actor is auth.uid(): null for the service role or the migration owner.
-- detail keeps the old and new name, summary and status, so the record holds
-- what the website said even after the row changes or goes.
create function portal.audit_public_event()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  was_public boolean := tg_op <> 'INSERT' and old.visibility = 'public';
  is_public  boolean := tg_op <> 'DELETE' and new.visibility = 'public';
  act text;
begin
  if not (was_public or is_public) then
    return null;
  end if;

  if tg_op = 'DELETE' then
    act := 'event.public_deleted';
  elsif not was_public then
    act := 'event.public_on';
  elsif not is_public then
    act := 'event.public_off';
  elsif new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    act := 'event.public_confirmed';
  elsif (new.title, new.public_summary, new.status, new.starts_at, new.ends_at, new.all_day,
         new.recurrence, new.recurrence_until, new.location_id, new.ministry_id)
        is distinct from
        (old.title, old.public_summary, old.status, old.starts_at, old.ends_at, old.all_day,
         old.recurrence, old.recurrence_until, old.location_id, old.ministry_id) then
    act := 'event.public_edited';
  else
    return null;
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values (
    (select auth.uid()),
    act,
    'event',
    case when tg_op = 'DELETE' then old.id else new.id end,
    jsonb_build_object(
      'title', case when tg_op = 'DELETE' then null else new.title end,
      'public_summary', case when tg_op = 'DELETE' then null else new.public_summary end,
      'status', case when tg_op = 'DELETE' then null else new.status::text end,
      'old_title', case when tg_op = 'INSERT' then null else old.title end,
      'old_public_summary', case when tg_op = 'INSERT' then null else old.public_summary end,
      'old_status', case when tg_op = 'INSERT' then null else old.status::text end
    )
  );
  return null;
end
$$;

revoke all on function portal.audit_public_event() from public, anon, authenticated;

create trigger audit_public_event
  after insert or update or delete on public.events
  for each row execute function portal.audit_public_event();
