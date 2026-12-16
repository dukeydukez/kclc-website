-- KCLC staff portal: staff birthdays and preferred names
-- (docs/superpowers/specs/2026-12-16-staff-birthdays-design.md).
--
-- 1. Five nullable columns on public.profiles: preferred_name, birthday_month,
--    birthday_day, birth_year and details_answered_at (null means the About
--    you screen is still due). Check constraints use plain arithmetic, so a bad
--    row from any writer raises 23514: month and day come as a pair, the day
--    fits the month (Feb 29 allowed), a year needs a birthday and Feb 29 with a
--    year needs a leap year.
--    calendar_feeds.include_birthdays (default false) is the owner's switch for
--    birthdays in their private phone feed; the owner sets it under the
--    existing RLS through a new column update grant.
-- 2. Year-hiding, as for email, phone and show_online: authenticated gets a
--    column select grant on preferred_name, birthday_month and birthday_day
--    only. birth_year and details_answered_at have no column grant; a person
--    reads their own through portal.my_details(), which like every new RPC
--    needs approval and two-step (and details_answered_at
--    through portal.my_access(), which the proxy gate reads), and super admins
--    read years through portal.birth_years() and portal.admin_profile_facts(),
--    both gated on portal.can_manage_people().
-- 3. portal.guard_profile_details(), a before-update trigger (runs as the
--    caller so current_user tells API roles apart):
--      * when status moves to suspended or declined it nulls all five columns,
--        whoever the writer is (offboard_person included). The status change
--        is audited already, so the clear is not audited separately. A
--        reinstated person sees the About you screen again.
--      * otherwise it refuses any change to the five columns from
--        authenticated or anon (42501). Writes go through the functions below.
-- 4. portal.set_my_details(name, month, day, year): approved callers with
--    two-step satisfied only (42501). The name is trimmed and a blank one is
--    stored as null; at most 60 characters with no control, invisible-format
--    or bidi characters (the src/lib/portal/linkify.ts set). Bad dates, a year
--    without a birthday and a year outside 1900 to this Toronto year raise
--    22023. Stamps details_answered_at and writes one 'profile.details' audit
--    row recording what changed, never the values: the audit log outlives a
--    profile and must not keep a birthday someone withdrew.
-- 5. portal.admin_clear_preferred_name(profile): super admins only (42501),
--    22023 for an unknown profile, as offboard_person does. Audited as
--    'profile.preferred_name_cleared'. Known limit: the person can set the same
--    name again; their 'profile.details' row (preferred_name_changed: true)
--    shows when.
-- 6. portal.my_access() and portal.admin_profile_facts() are dropped and
--    recreated with the new columns, then re-granted (a dropped function loses
--    its grants), as 20261215000300 and 20261215001500 did.

-- 1 ---------------------------------------------------------------------------
alter table public.profiles
  add column preferred_name text,
  add column birthday_month smallint,
  add column birthday_day smallint,
  add column birth_year smallint,
  add column details_answered_at timestamptz;

alter table public.profiles
  add constraint profiles_preferred_name_len
    check (char_length(preferred_name) between 1 and 60),
  add constraint profiles_birthday_pair
    check ((birthday_month is null) = (birthday_day is null)),
  add constraint profiles_birthday_valid
    check (birthday_month between 1 and 12
           and birthday_day between 1 and case when birthday_month = 2 then 29
                                               when birthday_month in (4, 6, 9, 11) then 30
                                               else 31 end),
  add constraint profiles_birth_year_valid
    check (birth_year is null
           or (birthday_month is not null
               and birth_year between 1900 and 2100
               and (not (birthday_month = 2 and birthday_day = 29)
                    or (birth_year % 4 = 0 and (birth_year % 100 <> 0 or birth_year % 400 = 0)))));

alter table public.calendar_feeds
  add column include_birthdays boolean not null default false;

grant update (include_birthdays) on public.calendar_feeds to authenticated;

-- 2 ---------------------------------------------------------------------------
-- No grant on birth_year or details_answered_at, on purpose.
grant select (preferred_name, birthday_month, birthday_day) on public.profiles to authenticated;

create function portal.my_details()
returns table (
  preferred_name text,
  birthday_month smallint,
  birthday_day smallint,
  birth_year smallint,
  details_answered_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select p.preferred_name, p.birthday_month, p.birthday_day, p.birth_year, p.details_answered_at
  from public.profiles p
  where p.id = (select auth.uid())
    and portal.is_approved()
    and portal.mfa_satisfied()
$$;

-- The status filter is explicit: a super admin's RLS also shows suspended rows,
-- and this function doesn't use RLS at all.
create function portal.birth_years()
returns table (profile_id uuid, birth_year smallint)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.birth_year
  from public.profiles p
  where portal.can_manage_people()
    and p.status = 'approved'
    and p.birth_year is not null
$$;

-- 3 ---------------------------------------------------------------------------
create function portal.guard_profile_details()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('suspended', 'declined') and new.status is distinct from old.status then
    new.preferred_name := null;
    new.birthday_month := null;
    new.birthday_day := null;
    new.birth_year := null;
    new.details_answered_at := null;
    return new;
  end if;

  if current_user in ('authenticated', 'anon')
     and (new.preferred_name is distinct from old.preferred_name
          or new.birthday_month is distinct from old.birthday_month
          or new.birthday_day is distinct from old.birthday_day
          or new.birth_year is distinct from old.birth_year
          or new.details_answered_at is distinct from old.details_answered_at) then
    raise exception 'birthday and preferred name are set through portal.set_my_details'
      using errcode = '42501';
  end if;

  return new;
end
$$;

create trigger guard_profile_details
  before update on public.profiles
  for each row execute function portal.guard_profile_details();

-- 4 ---------------------------------------------------------------------------
create function portal.set_my_details(p_preferred_name text, p_month int, p_day int, p_year int)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  toronto_year int := extract(year from (now() at time zone 'America/Toronto'))::int;
  -- Trim every Unicode space, not only ASCII: a name of only no-break spaces is no name.
  name text := nullif(regexp_replace(p_preferred_name,
    '^[\s\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+|[\s\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+$',
    '', 'g'), '');
  was_name text;
  was_answered timestamptz;
begin
  if not (portal.is_approved() and portal.mfa_satisfied()) then
    raise exception 'only approved staff can set their details' using errcode = '42501';
  end if;

  if name is not null then
    if char_length(name) > 60 then
      raise exception 'a preferred name is at most 60 characters' using errcode = '22023';
    end if;
    if name ~ '[[:cntrl:]]'
       or name ~ '[\u0080-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\u2066-\u206f\ufeff]' then
      raise exception 'a preferred name can''t hold control or invisible characters' using errcode = '22023';
    end if;
  end if;

  if (p_month is null) <> (p_day is null) then
    raise exception 'a birthday needs a month and a day' using errcode = '22023';
  end if;
  if p_month is not null
     and not (p_month between 1 and 12
              and p_day between 1 and case when p_month = 2 then 29
                                           when p_month in (4, 6, 9, 11) then 30
                                           else 31 end) then
    raise exception 'that birthday isn''t a real date' using errcode = '22023';
  end if;
  if p_year is not null then
    if p_month is null then
      raise exception 'a birth year needs a birthday' using errcode = '22023';
    end if;
    if p_year not between 1900 and toronto_year then
      raise exception 'a birth year runs from 1900 to this year' using errcode = '22023';
    end if;
    if p_month = 2 and p_day = 29
       and not (p_year % 4 = 0 and (p_year % 100 <> 0 or p_year % 400 = 0)) then
      raise exception 'February 29 needs a leap year' using errcode = '22023';
    end if;
  end if;

  select p.preferred_name, p.details_answered_at into was_name, was_answered
  from public.profiles p where p.id = caller for update;

  update public.profiles
     set preferred_name = name,
         birthday_month = p_month,
         birthday_day = p_day,
         birth_year = p_year,
         details_answered_at = now()
   where id = caller;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values (caller, 'profile.details', 'profile', caller,
          jsonb_build_object(
            'first_answer', was_answered is null,
            'preferred_name_changed', name is distinct from was_name,
            'birthday', case when p_month is null then 'not_shared' else 'shared' end,
            'year', case when p_year is null then 'not_shared' else 'shared' end));
end
$$;

-- 5 ---------------------------------------------------------------------------
create function portal.admin_clear_preferred_name(p_profile uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not portal.can_manage_people() then
    raise exception 'only a super admin can clear a preferred name' using errcode = '42501';
  end if;

  update public.profiles set preferred_name = null where id = p_profile;
  if not found then
    raise exception 'no such person' using errcode = '22023';
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'profile.preferred_name_cleared', 'profile', p_profile, '{}'::jsonb);
end
$$;

-- 6 ---------------------------------------------------------------------------
-- my_access gains details_answered_at (the proxy's About you gate).
drop function portal.my_access();
create function portal.my_access()
returns table (
  status public.account_status,
  church_role public.church_role,
  mfa_required_from date,
  email_announcements boolean,
  email_digest boolean,
  details_answered_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select p.status, p.church_role, p.mfa_required_from, p.email_announcements, p.email_digest,
         p.details_answered_at
  from public.profiles p
  where p.id = (select auth.uid())
$$;

-- admin_profile_facts gains the birthday, year, preferred name and answered stamp.
drop function portal.admin_profile_facts(uuid);
create function portal.admin_profile_facts(p_profile uuid default null)
returns table (
  id uuid,
  requested_ministries text[],
  email_confirmed boolean,
  mfa_required_from date,
  approved_at timestamptz,
  created_at timestamptz,
  preferred_name text,
  birthday_month smallint,
  birthday_day smallint,
  birth_year smallint,
  details_answered_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.requested_ministries, p.email_confirmed, p.mfa_required_from, p.approved_at, p.created_at,
         p.preferred_name, p.birthday_month, p.birthday_day, p.birth_year, p.details_answered_at
  from public.profiles p
  where portal.can_manage_people()
    and (p_profile is null or p.id = p_profile)
$$;

-- Privileges: revoke first, then grant only what callers need. The trigger
-- function gets no execute grant.
revoke all on function
  portal.my_details(),
  portal.birth_years(),
  portal.set_my_details(text, int, int, int),
  portal.admin_clear_preferred_name(uuid),
  portal.my_access(),
  portal.admin_profile_facts(uuid)
from public, anon, authenticated;
revoke all on function portal.guard_profile_details() from public, anon, authenticated, service_role;
grant execute on function
  portal.my_details(),
  portal.birth_years(),
  portal.set_my_details(text, int, int, int),
  portal.admin_clear_preferred_name(uuid),
  portal.my_access(),
  portal.admin_profile_facts(uuid)
to authenticated, service_role;
