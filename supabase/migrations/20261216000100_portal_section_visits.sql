-- 20261216000100: What's New. One row per person per portal section records
-- when they last looked, so the home card and nav dots can show what's new.
--
--   * section_visits: own-row only, approved people only, behind the two-step
--     gate like every other portal table.
--   * seen_at is the database clock. A trigger overwrites whatever a caller
--     sends, so even a direct table write can't backdate or future-date it.
--   * portal.mark_seen(sections) is the one write path the app uses. It is
--     security invoker, so RLS applies to it exactly as to a direct write.
--   * Counts of "new" items run through the caller's own RLS (events_select
--     hides leadership events from staff), so no visibility leaks here.

create type public.portal_section as enum ('updates', 'calendar', 'forum');

create table public.section_visits (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  section public.portal_section not null,
  seen_at timestamptz not null default now(),
  primary key (profile_id, section)
);

create function portal.stamp_section_visit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.seen_at := now();
  return new;
end;
$$;

create trigger section_visits_stamp
  before insert or update on public.section_visits
  for each row execute function portal.stamp_section_visit();

alter table public.section_visits enable row level security;

revoke all on public.section_visits from anon, authenticated;
grant select on public.section_visits to authenticated;
grant insert (profile_id, section) on public.section_visits to authenticated;
grant update (seen_at) on public.section_visits to authenticated;

-- Two-factor gate (restrictive: ANDed with the own-row policies).
create policy section_visits_mfa_gate on public.section_visits as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

create policy section_visits_select_own on public.section_visits
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select portal.is_approved()));

create policy section_visits_insert_own on public.section_visits
  for insert to authenticated
  with check (profile_id = (select auth.uid()) and (select portal.is_approved()));

create policy section_visits_update_own on public.section_visits
  for update to authenticated
  using (profile_id = (select auth.uid()) and (select portal.is_approved()))
  with check (profile_id = (select auth.uid()) and (select portal.is_approved()));

create function portal.mark_seen(p_sections public.portal_section[])
returns void
language sql security invoker
set search_path = ''
as $$
  insert into public.section_visits (profile_id, section)
  select (select auth.uid()), s
  from unnest(p_sections) as s
  on conflict (profile_id, section) do update set seen_at = excluded.seen_at
$$;

revoke all on function portal.mark_seen(public.portal_section[]) from public, anon;
grant execute on function portal.mark_seen(public.portal_section[]) to authenticated;

revoke all on function portal.stamp_section_visit() from public, anon, authenticated;
