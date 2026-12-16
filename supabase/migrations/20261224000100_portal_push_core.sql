-- KCLC staff portal: alerts, part 1. Device subscriptions, alert switches, the
-- app-icon badge count, the person-facing RPCs and the status trigger. The
-- outbox, source triggers and drain RPCs follow in 20261224000200.
--
-- 1. public.push_subscriptions: one row per device. The endpoint must be
--    https on one of four push-service hosts (Apple, FCM, Mozilla, WNS), at
--    most 1,000 characters; the keys are base64url with fixed lengths; the
--    device label comes from a fixed list. authenticated reads only id,
--    profile_id, device_label and dates (never the endpoint or keys) and may
--    delete its own rows. There is no insert or update grant: writes go
--    through portal.save_push_subscription.
-- 2. public.push_prefs: one row per person, absent means defaults (all on
--    except birthdays). Writes go through portal.set_push_pref, a security
--    invoker RPC, because a PostgREST upsert's do-update touches profile_id,
--    which has no update grant (42501).
-- 3. Person RPCs (authenticated and service_role). Each raises 42501 unless
--    the caller is approved and mfa_satisfied():
--      save_push_subscription   format rules first (22023). An endpoint held
--                               by someone else is taken over only when both
--                               keys match (holding the endpoint and keys
--                               proves the device is in hand); wrong keys
--                               return null and change nothing, the same
--                               answer the page gives for a save, so it
--                               can't probe whose endpoint it is. At most 10
--                               devices per person (23514), checked before
--                               the owner, so the cap can't probe either.
--      forget_push_endpoint     deletes the row when it is the caller's, or
--                               when both keys match. Returns void either
--                               way, so it can't probe for an endpoint.
--      touch_push_subscription  true and a fresh last_seen_at on the
--                               caller's own row; false otherwise.
--      my_badge_count           badge_counts for the caller.
--      set_push_pref            one static statement per category; 22023
--                               for test.
-- 4. Service role only: badge_counts (the one SQL source for the badge, the
--    same filters as newItems in src/lib/portal/seen/load.ts under the
--    recipient's RLS) and push_pref_on.
-- 5. portal.drop_push_on_status_change: suspending or declining someone
--    (offboard_person included) deletes their subscriptions at once.
--    20261224000200 extends it to the outbox.
-- 6. portal.record_auth_attempt gains 'push_save' (10 an hour per person,
--    keyed on an HMAC of auth.uid() by the server), which the save action
--    asks before calling save_push_subscription.

create type public.push_category as enum
  ('updates', 'forum_replies', 'event_decisions', 'plan_reviews', 'admin_signups', 'birthdays', 'test');

-- Subscriptions -----------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}$'),
  device_label text not null check (device_label in ('iPhone', 'iPad', 'Android', 'Mac', 'Windows', 'Other')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  failure_count smallint not null default 0,
  constraint push_subscriptions_endpoint_host check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'
  )
);

create index push_subscriptions_profile_idx on public.push_subscriptions (profile_id);

alter table public.push_subscriptions enable row level security;

revoke all on public.push_subscriptions from anon, authenticated;
grant select (id, profile_id, device_label, created_at, last_seen_at, last_success_at), delete
  on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

create policy push_subscriptions_mfa_gate on public.push_subscriptions as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select portal.is_approved()));

create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (profile_id = (select auth.uid()) and (select portal.is_approved()));

-- Preferences -------------------------------------------------------------------
create table public.push_prefs (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  updates boolean not null default true,
  forum_replies boolean not null default true,
  event_decisions boolean not null default true,
  plan_reviews boolean not null default true,
  admin_signups boolean not null default true,
  birthdays boolean not null default false,
  updated_at timestamptz not null default now()
);

create function portal.stamp_push_prefs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger push_prefs_stamp
  before insert or update on public.push_prefs
  for each row execute function portal.stamp_push_prefs();

alter table public.push_prefs enable row level security;

revoke all on public.push_prefs from anon, authenticated;
grant select on public.push_prefs to authenticated;
grant insert (profile_id, updates, forum_replies, event_decisions, plan_reviews, admin_signups, birthdays)
  on public.push_prefs to authenticated;
grant update (updates, forum_replies, event_decisions, plan_reviews, admin_signups, birthdays)
  on public.push_prefs to authenticated;
grant select, insert, update, delete on public.push_prefs to service_role;

create policy push_prefs_mfa_gate on public.push_prefs as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

create policy push_prefs_select_own on public.push_prefs
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select portal.is_approved()));

create policy push_prefs_insert_own on public.push_prefs
  for insert to authenticated
  with check (profile_id = (select auth.uid()) and (select portal.is_approved()));

create policy push_prefs_update_own on public.push_prefs
  for update to authenticated
  using (profile_id = (select auth.uid()) and (select portal.is_approved()))
  with check (profile_id = (select auth.uid()) and (select portal.is_approved()));

-- One switch. Security invoker: RLS and the column grants apply as to a direct write.
create function portal.set_push_pref(p_category public.push_category, p_on boolean)
returns void
language plpgsql security invoker
set search_path = ''
as $$
begin
  if not (select portal.is_approved()) or not (select portal.mfa_satisfied()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_category is null or p_on is null or p_category = 'test' then
    raise exception 'unknown alert switch' using errcode = '22023';
  end if;
  case p_category
    when 'updates' then
      insert into public.push_prefs (profile_id, updates) values ((select auth.uid()), p_on)
      on conflict (profile_id) do update set updates = excluded.updates;
    when 'forum_replies' then
      insert into public.push_prefs (profile_id, forum_replies) values ((select auth.uid()), p_on)
      on conflict (profile_id) do update set forum_replies = excluded.forum_replies;
    when 'event_decisions' then
      insert into public.push_prefs (profile_id, event_decisions) values ((select auth.uid()), p_on)
      on conflict (profile_id) do update set event_decisions = excluded.event_decisions;
    when 'plan_reviews' then
      insert into public.push_prefs (profile_id, plan_reviews) values ((select auth.uid()), p_on)
      on conflict (profile_id) do update set plan_reviews = excluded.plan_reviews;
    when 'admin_signups' then
      insert into public.push_prefs (profile_id, admin_signups) values ((select auth.uid()), p_on)
      on conflict (profile_id) do update set admin_signups = excluded.admin_signups;
    when 'birthdays' then
      insert into public.push_prefs (profile_id, birthdays) values ((select auth.uid()), p_on)
      on conflict (profile_id) do update set birthdays = excluded.birthdays;
  end case;
end;
$$;

-- The person's switch for one category, or the default when they have no row.
create function portal.push_pref_on(p_profile uuid, p_category public.push_category)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select case p_category
              when 'updates' then pp.updates
              when 'forum_replies' then pp.forum_replies
              when 'event_decisions' then pp.event_decisions
              when 'plan_reviews' then pp.plan_reviews
              when 'admin_signups' then pp.admin_signups
              when 'birthdays' then pp.birthdays
              when 'test' then true
            end
       from public.push_prefs pp
      where pp.profile_id = p_profile),
    p_category <> 'birthdays'
  )
$$;

-- Person RPCs -------------------------------------------------------------------
create function portal.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_device_label text
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
  v_p256dh text;
  v_auth text;
  v_id uuid;
begin
  if v_uid is null or not portal.is_approved() or not portal.mfa_satisfied() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- The same rules as the table checks, tested first so a bad value is 22023, not 23514.
  if p_endpoint is null
     or char_length(p_endpoint) > 1000
     or p_endpoint !~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{16,32}$'
     or p_device_label is null
     or p_device_label not in ('iPhone', 'iPad', 'Android', 'Mac', 'Windows', 'Other') then
    raise exception 'subscription not valid' using errcode = '22023';
  end if;

  -- One save at a time per person, so the device cap holds under concurrency.
  perform 1 from public.profiles p where p.id = v_uid for update;

  select s.profile_id, s.p256dh, s.auth into v_owner, v_p256dh, v_auth
    from public.push_subscriptions s
   where s.endpoint = p_endpoint
   for update;

  -- The cap comes before the owner check: at 10 devices someone else's endpoint gets the
  -- same 23514 as a free one, so the cap can't tell the caller who holds an endpoint.
  if v_owner is distinct from v_uid
     and (select count(*) from public.push_subscriptions s where s.profile_id = v_uid) >= 10 then
    raise exception 'remove a device first' using errcode = '23514';
  end if;

  if found and v_owner <> v_uid then
    -- Handover: only someone holding the device's keys may take its row over.
    if v_p256dh = p_p256dh and v_auth = p_auth then
      delete from public.push_subscriptions s where s.endpoint = p_endpoint;
    else
      -- No error: a refusal here would tell the caller someone else holds this endpoint.
      return null;
    end if;
  end if;

  insert into public.push_subscriptions as s (profile_id, endpoint, p256dh, auth, device_label)
  values (v_uid, p_endpoint, p_p256dh, p_auth, p_device_label)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        device_label = excluded.device_label,
        last_seen_at = now(),
        -- New keys mean a new subscription on the same endpoint: old failures don't count against it.
        failure_count = case when s.p256dh is distinct from excluded.p256dh or s.auth is distinct from excluded.auth
                             then 0 else s.failure_count end,
        last_failure_at = case when s.p256dh is distinct from excluded.p256dh or s.auth is distinct from excluded.auth
                               then null else s.last_failure_at end
    where s.profile_id = v_uid
  returning s.id into v_id;

  -- Someone else saved this endpoint between the check and the insert: the same quiet null.
  return v_id;
end;
$$;

create function portal.forget_push_endpoint(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not portal.is_approved() or not portal.mfa_satisfied() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.push_subscriptions s
   where s.endpoint = p_endpoint
     and (s.profile_id = v_uid or (s.p256dh = p_p256dh and s.auth = p_auth));
end;
$$;

create function portal.touch_push_subscription(p_endpoint text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not portal.is_approved() or not portal.mfa_satisfied() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.push_subscriptions s
     set last_seen_at = now()
   where s.endpoint = p_endpoint and s.profile_id = v_uid;
  return found;
end;
$$;

-- Badge -------------------------------------------------------------------------
-- Per approved recipient: posts, events and threads created after that
-- section's visit (or in the last 14 days, FIRST_VISIT_LOOKBACK_MS) by someone
-- else (a null author counts as someone else). Events skip declined ones, and
-- leadership-visibility ones unless the recipient is super_admin, admin or
-- leadership (events_select). Threads skip removed ones. Every other id is 0.
create function portal.badge_counts(p_profiles uuid[])
returns table (profile_id uuid, badge int)
language sql stable security definer
set search_path = ''
as $$
  with ids as (
    select distinct u.id from unnest(p_profiles) as u(id) where u.id is not null
  ),
  people as (
    select i.id,
           -- The same role list as portal.is_leadership() (20261215001500), which
           -- events_select uses; it reads auth.uid(), so it can't be called per recipient here.
           p.church_role in ('super_admin', 'admin', 'leadership') as sees_leadership,
           coalesce((select v.seen_at from public.section_visits v where v.profile_id = i.id and v.section = 'updates'),
                    now() - interval '14 days') as updates_since,
           coalesce((select v.seen_at from public.section_visits v where v.profile_id = i.id and v.section = 'calendar'),
                    now() - interval '14 days') as calendar_since,
           coalesce((select v.seen_at from public.section_visits v where v.profile_id = i.id and v.section = 'forum'),
                    now() - interval '14 days') as forum_since
      from ids i
      join public.profiles p on p.id = i.id and p.status = 'approved'
  )
  select i.id,
         coalesce((
           select (
             (select count(*) from public.posts x
               where x.created_at > pe.updates_since
                 and (x.author_id is null or x.author_id <> pe.id))
           + (select count(*) from public.events x
               where x.created_at > pe.calendar_since
                 and (x.created_by is null or x.created_by <> pe.id)
                 and x.status <> 'declined'
                 and (x.visibility <> 'leadership' or pe.sees_leadership))
           + (select count(*) from public.forum_threads x
               where x.created_at > pe.forum_since
                 and (x.author_id is null or x.author_id <> pe.id)
                 and x.removed_at is null)
           )::int
           from people pe where pe.id = i.id
         ), 0)
    from ids i
$$;

create function portal.my_badge_count()
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not portal.is_approved() or not portal.mfa_satisfied() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((select b.badge from portal.badge_counts(array[v_uid]) b), 0);
end;
$$;

-- Status trigger ----------------------------------------------------------------
-- Not wrapped in an exception handler: if this delete fails, the status change
-- should fail with it rather than leave a suspended person's devices alerting.
create function portal.drop_push_on_status_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status in ('suspended', 'declined') and new.status is distinct from old.status then
    delete from public.push_subscriptions s where s.profile_id = new.id;
  end if;
  return null;
end;
$$;

create trigger profiles_drop_push
  after update of status on public.profiles
  for each row execute function portal.drop_push_on_status_change();

-- Save throttle -----------------------------------------------------------------
-- The same log and function as the auth and public-form throttles
-- (20261222000100, 20261222000200), with 'push_save' added. prune_logs()
-- already clears portal.auth_attempt_log after a day.
alter table portal.auth_attempt_log
  drop constraint auth_attempt_log_action_check;
alter table portal.auth_attempt_log
  add constraint auth_attempt_log_action_check
  check (action in ('signup', 'signin', 'signin_ip', 'magic_link', 'reset', 'contact', 'subscribe', 'push_save'));

-- Same body as 20261222000200, with push_save in the limit table.
create or replace function portal.record_auth_attempt(p_action text, p_key_hash text)
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  max_attempts integer;
  recent integer;
begin
  max_attempts := case p_action
    when 'signup' then 20      -- per IP, after Turnstile
    when 'signin' then 10      -- per IP + email
    when 'signin_ip' then 30   -- per IP, across all emails
    when 'magic_link' then 5   -- per IP + email
    when 'reset' then 5        -- per IP + email
    when 'contact' then 5      -- per IP
    when 'subscribe' then 5    -- per IP
    when 'push_save' then 10   -- per person (auth.uid())
  end;
  if max_attempts is null then
    raise exception 'unknown auth throttle action' using errcode = '22023';
  end if;
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'auth throttle key must be a hex SHA-256 digest' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('portal.auth_attempt_log:' || p_action || ':' || p_key_hash));

  select count(*) into recent
  from portal.auth_attempt_log l
  where l.action = p_action
    and l.key_hash = p_key_hash
    and l.attempted_at > now() - interval '1 hour';
  if recent >= max_attempts then
    return false;
  end if;

  insert into portal.auth_attempt_log (action, key_hash) values (p_action, p_key_hash);
  return true;
end
$$;

-- Privileges --------------------------------------------------------------------
revoke all on function portal.record_auth_attempt(text, text) from public, anon, authenticated;
grant execute on function portal.record_auth_attempt(text, text) to service_role;
revoke all on function portal.save_push_subscription(text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function portal.forget_push_endpoint(text, text, text) from public, anon, authenticated, service_role;
revoke all on function portal.touch_push_subscription(text) from public, anon, authenticated, service_role;
revoke all on function portal.my_badge_count() from public, anon, authenticated, service_role;
revoke all on function portal.set_push_pref(public.push_category, boolean) from public, anon, authenticated, service_role;
revoke all on function portal.badge_counts(uuid[]) from public, anon, authenticated, service_role;
revoke all on function portal.push_pref_on(uuid, public.push_category) from public, anon, authenticated, service_role;
revoke all on function portal.drop_push_on_status_change() from public, anon, authenticated, service_role;
revoke all on function portal.stamp_push_prefs() from public, anon, authenticated, service_role;

grant execute on function portal.save_push_subscription(text, text, text, text) to authenticated, service_role;
grant execute on function portal.forget_push_endpoint(text, text, text) to authenticated, service_role;
grant execute on function portal.touch_push_subscription(text) to authenticated, service_role;
grant execute on function portal.my_badge_count() to authenticated, service_role;
grant execute on function portal.set_push_pref(public.push_category, boolean) to authenticated, service_role;
grant execute on function portal.badge_counts(uuid[]) to service_role;
grant execute on function portal.push_pref_on(uuid, public.push_category) to service_role;
