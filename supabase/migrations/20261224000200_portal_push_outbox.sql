-- KCLC staff portal: alerts, part 2. The outbox, the source triggers, the
-- drain RPCs, birthday queueing, pruning and the pg_cron schedule. Part 1
-- (20261224000100) holds subscriptions, preferences and the badge count.
--
-- 1. public.push_outbox: one row per person per event. It stores no text: a
--    category, a variant, a source id and (birthdays only) a count. The app's
--    fixed wording table turns those into a notification. RLS on with the MFA
--    gate and no other policy; anon and authenticated have no grants. Only the
--    definer functions below and the service role touch it.
-- 2. portal.enqueue_push (definer, no authenticated grant) queues a row for
--    each recipient who is approved, isn't the actor, has a device, has the
--    category on, and (for admin_signups) is a super admin. A second call with
--    the same dedupe key queues nothing.
-- 3. Source triggers (after-row, definer). Each body catches others and raises
--    a warning, so a push fault never blocks the post, reply or decision:
--      posts insert                 every approved person but the author
--      forum_replies insert         thread author and earlier live repliers
--      events status               proposed to confirmed or declined: creator
--                                   and owner, minus auth.uid() and approved_by
--      plan_comments insert         approved ministry members but the author
--      ministry_plans status       to or from final: ministry members
--      profiles email_confirmed    pending person confirmed: super admins
-- 4. portal.drop_push_on_status_change (from part 1) now also deletes the
--    person's queued and sending rows on suspension or decline.
-- 5. Person RPC: queue_test_push (approved and MFA; three an hour, then 54000).
-- 6. Service role only: queue_birthday_pushes (acts at 09:00 Toronto only),
--    push_due, skip_due_push, claim_push_batch, finish_push, prune_push.
--    claim_push_batch runs, in order: reclaim stale sending rows, the
--    quiet-hours hold, skip rows that can't or shouldn't go, claim with
--    for update skip locked. Reclaiming before the hold means a reclaimed row
--    can't go out during quiet hours.
-- 7. pg_cron: portal-push-birthdays hourly and portal-push-prune at 08:30 UTC.
--    The per-minute sweep is Vercel Cron (/api/portal/push/drain), not pg_cron.
--    No pg_net, no Vault. Where pg_cron is missing (PGlite) it warns only.

create type public.push_outbox_status as enum ('queued', 'sending', 'sent', 'skipped', 'dead');

-- Outbox ------------------------------------------------------------------------
create table public.push_outbox (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  category public.push_category not null,
  variant text not null check (variant in ('new', 'approved', 'declined', 'comment', 'final', 'reopened')),
  ref_id uuid,
  item_count smallint check (item_count between 1 and 99),
  dedupe_key text not null check (char_length(dedupe_key) <= 120),
  status public.push_outbox_status not null default 'queued',
  attempts smallint not null default 0,
  send_after timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_status smallint,
  created_at timestamptz not null default now(),
  unique (profile_id, dedupe_key)
);

create index push_outbox_due_idx on public.push_outbox (send_after) where status = 'queued';
create index push_outbox_sending_idx on public.push_outbox (claimed_at) where status = 'sending';
create index push_outbox_created_idx on public.push_outbox (created_at);

alter table public.push_outbox enable row level security;

revoke all on public.push_outbox from anon, authenticated;
grant select, insert, update, delete on public.push_outbox to service_role;

create policy push_outbox_mfa_gate on public.push_outbox as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

-- Queueing ----------------------------------------------------------------------
create function portal.enqueue_push(
  p_recipients uuid[], p_actor uuid, p_category public.push_category, p_variant text,
  p_ref uuid, p_count smallint, p_dedupe text
)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  insert into public.push_outbox (profile_id, category, variant, ref_id, item_count, dedupe_key)
  select p.id, p_category, p_variant, p_ref, p_count, p_dedupe
    from public.profiles p
   where p.id = any (p_recipients)
     and p.status = 'approved'
     and p.id is distinct from p_actor
     and exists (select 1 from public.push_subscriptions s where s.profile_id = p.id)
     and portal.push_pref_on(p.id, p_category)
     and (p_category <> 'admin_signups' or p.church_role = 'super_admin')
  on conflict (profile_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Source triggers ---------------------------------------------------------------
-- Posts are visible to every approved person, so every approved person is a recipient.
create function portal.push_on_post()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  begin
    perform portal.enqueue_push(
      array(select p.id from public.profiles p where p.status = 'approved'),
      new.author_id, 'updates', 'new', new.id, null, 'post:' || new.id
    );
  exception when others then
    raise warning 'push enqueue failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger posts_push
  after insert on public.posts
  for each row execute function portal.push_on_post();

create function portal.push_on_forum_reply()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_thread_author uuid;
  v_thread_removed timestamptz;
begin
  begin
    if new.removed_at is not null then
      return null;
    end if;
    select t.author_id, t.removed_at into v_thread_author, v_thread_removed
      from public.forum_threads t where t.id = new.thread_id;
    if not found or v_thread_removed is not null then
      return null;
    end if;
    perform portal.enqueue_push(
      array(
        select v_thread_author
        union
        select r.author_id from public.forum_replies r
         where r.thread_id = new.thread_id
           and r.id <> new.id
           and r.removed_at is null
           and r.created_at <= new.created_at
      ),
      new.author_id, 'forum_replies', 'new', new.id, null, 'reply:' || new.id
    );
  exception when others then
    raise warning 'push enqueue failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger forum_replies_push
  after insert on public.forum_replies
  for each row execute function portal.push_on_forum_reply();

-- Only a decision on a proposed event alerts. The approver is left out whether
-- they acted through the API (auth.uid()) or a trusted writer named them
-- (approved_by). The dedupe key carries approved_at in milliseconds, so an
-- event sent back to proposed and decided again alerts again.
create function portal.push_on_event_decision()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  begin
    if old.status = 'proposed' and new.status in ('confirmed', 'declined') then
      perform portal.enqueue_push(
        array(
          select r.id from unnest(array[new.created_by, new.owner_id]) as r(id)
           where r.id is distinct from new.approved_by
        ),
        (select auth.uid()),
        'event_decisions',
        case when new.status = 'confirmed' then 'approved' else 'declined' end,
        new.id, null,
        'event:' || new.id || ':' || new.status || ':'
          || (extract(epoch from coalesce(new.approved_at, now())) * 1000)::bigint
      );
    end if;
  exception when others then
    raise warning 'push enqueue failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger events_push
  after update of status on public.events
  for each row execute function portal.push_on_event_decision();

-- Comments and offline notes, replies included. A reviewer who isn't a member
-- writes the comment but is never a recipient.
create function portal.push_on_plan_comment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  begin
    perform portal.enqueue_push(
      array(select m.profile_id from public.ministry_members m where m.ministry_id = new.ministry_id),
      new.author_id, 'plan_reviews', 'comment', new.ministry_id, null, 'plan-comment:' || new.id
    );
  exception when others then
    raise warning 'push enqueue failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger plan_comments_push
  after insert on public.plan_comments
  for each row execute function portal.push_on_plan_comment();

create function portal.push_on_plan_status()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_variant text;
begin
  begin
    if new.status = 'final' and old.status <> 'final' then
      v_variant := 'final';
    elsif old.status = 'final' and new.status <> 'final' then
      v_variant := 'reopened';
    else
      return null;
    end if;
    perform portal.enqueue_push(
      array(select m.profile_id from public.ministry_members m where m.ministry_id = new.ministry_id),
      (select auth.uid()), 'plan_reviews', v_variant, new.ministry_id, null,
      'plan:' || new.ministry_id || ':' || new.status || ':'
        || extract(epoch from coalesce(new.finalized_at, now()))::bigint
    );
  exception when others then
    raise warning 'push enqueue failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger ministry_plans_push
  after update of status on public.ministry_plans
  for each row execute function portal.push_on_plan_status();

create function portal.push_on_signup_confirmed()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  begin
    if new.email_confirmed and not old.email_confirmed and new.status = 'pending' then
      perform portal.enqueue_push(
        array(select p.id from public.profiles p where p.church_role = 'super_admin' and p.status = 'approved'),
        new.id, 'admin_signups', 'new', null, null, 'signup:' || new.id
      );
    end if;
  exception when others then
    raise warning 'push enqueue failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger profiles_signup_push
  after update of email_confirmed on public.profiles
  for each row execute function portal.push_on_signup_confirmed();

-- Status trigger (replaces part 1's body) ---------------------------------------
-- Not wrapped in an exception handler: if a delete fails, the status change
-- fails with it rather than leave a suspended person's alerts pending.
create or replace function portal.drop_push_on_status_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status in ('suspended', 'declined') and new.status is distinct from old.status then
    delete from public.push_subscriptions s where s.profile_id = new.id;
    delete from public.push_outbox o where o.profile_id = new.id and o.status in ('queued', 'sending');
  end if;
  return null;
end;
$$;

-- Birthdays ---------------------------------------------------------------------
-- Hourly from pg_cron; acts only when it is 09:00 in Toronto, so 9 a.m. holds
-- through DST. The Feb 29 rule matches src/lib/portal/birthdays/dates.ts: a
-- Feb 29 birthday is celebrated on Feb 28 in a common year. Each recipient's
-- count leaves out their own birthday; nobody is alerted about themselves.
create function portal.queue_birthday_pushes(p_now timestamptz default now())
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_local timestamp := p_now at time zone 'America/Toronto';
  v_date date := (p_now at time zone 'America/Toronto')::date;
  v_month int := extract(month from v_date)::int;
  v_day int := extract(day from v_date)::int;
  v_year int := extract(year from v_date)::int;
  v_leap boolean := (v_year % 4 = 0 and v_year % 100 <> 0) or v_year % 400 = 0;
  v_count int;
begin
  if p_now is null or extract(hour from v_local) <> 9 then
    return 0;
  end if;

  with celebrants as (
    select p.id
      from public.profiles p
     where p.status = 'approved'
       and p.birthday_month is not null
       and ((p.birthday_month = v_month and p.birthday_day = v_day)
            or (p.birthday_month = 2 and p.birthday_day = 29 and v_month = 2 and v_day = 28 and not v_leap))
  ),
  recipients as (
    select r.id, (select count(*) from celebrants c where c.id <> r.id) as n
      from public.profiles r
     where r.status = 'approved'
       and exists (select 1 from public.push_subscriptions s where s.profile_id = r.id)
       and portal.push_pref_on(r.id, 'birthdays')
  )
  insert into public.push_outbox (profile_id, category, variant, item_count, dedupe_key)
  select rc.id, 'birthdays', 'new', least(rc.n, 99)::smallint, 'birthday:' || v_date
    from recipients rc
   where rc.n > 0
  on conflict (profile_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Test alert --------------------------------------------------------------------
create function portal.queue_test_push()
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
  -- One request at a time per person, so the hourly limit holds under concurrency.
  perform 1 from public.profiles p where p.id = v_uid for update;
  if (select count(*) from public.push_outbox o
       where o.profile_id = v_uid and o.category = 'test' and o.created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too many test alerts' using errcode = '54000';
  end if;
  insert into public.push_outbox (profile_id, category, variant, dedupe_key)
  values (v_uid, 'test', 'new', 'test:' || gen_random_uuid());
end;
$$;

-- Drain -------------------------------------------------------------------------
-- The route's cheap first check: anything due, or a sending row left behind.
create function portal.push_due()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.push_outbox o where o.status = 'queued' and o.send_after <= now())
      or exists (select 1 from public.push_outbox o
                  where o.status = 'sending' and o.claimed_at < now() - interval '5 minutes')
$$;

-- Feature switch off: due rows and stale sending rows are skipped, so nothing
-- piles up to flood out when the switch is turned on.
create function portal.skip_due_push()
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.push_outbox o
     set status = 'skipped'
   where (o.status = 'queued' and o.send_after <= now())
      or (o.status = 'sending' and o.claimed_at < now() - interval '5 minutes');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function portal.claim_push_batch(p_limit int, p_quiet_until timestamptz)
returns table (
  id uuid, profile_id uuid, category public.push_category, variant text, ref_id uuid,
  link_id uuid, item_count smallint, badge int, subscriptions jsonb
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'limit out of range' using errcode = '22023';
  end if;

  -- Every write below locks its rows with for update skip locked, so a nudge
  -- and the sweep running together skip each other's rows instead of waiting
  -- on them (no lock-order deadlock between overlapping updates).

  -- 1. Reclaim rows a crashed or timed-out drain left in sending.
  update public.push_outbox o
     set status = 'queued'
   where o.id in (select x.id from public.push_outbox x
                   where x.status = 'sending' and x.claimed_at < now() - interval '5 minutes'
                   for update skip locked);

  -- 2. Quiet hours: hold every due row but tests, reclaimed rows included.
  if p_quiet_until is not null then
    update public.push_outbox o
       set send_after = p_quiet_until
     where o.id in (select x.id from public.push_outbox x
                     where x.status = 'queued' and x.send_after <= now() and x.category <> 'test'
                     for update skip locked);
  end if;

  -- 3. Skip what can't or shouldn't go: the recipient left, lost the role, has
  --    no device or turned the category off, or the source is gone or removed.
  update public.push_outbox o
     set status = 'skipped'
   where o.id in (
     select x.id from public.push_outbox x
      where x.status = 'queued' and x.send_after <= now()
        and (
           not exists (select 1 from public.profiles p
                        where p.id = x.profile_id and p.status = 'approved'
                          and (x.category <> 'admin_signups' or p.church_role = 'super_admin'))
           or not exists (select 1 from public.push_subscriptions s where s.profile_id = x.profile_id)
           or not portal.push_pref_on(x.profile_id, x.category)
           or (x.category = 'updates'
               and not exists (select 1 from public.posts po where po.id = x.ref_id))
           or (x.category = 'forum_replies'
               and not exists (select 1 from public.forum_replies r
                                 join public.forum_threads t on t.id = r.thread_id
                                where r.id = x.ref_id and r.removed_at is null and t.removed_at is null))
           or (x.category = 'event_decisions'
               and not exists (select 1 from public.events e where e.id = x.ref_id))
           or (x.category = 'plan_reviews'
               and not exists (select 1 from public.ministries m where m.id = x.ref_id))
        )
      for update skip locked
   );

  -- 4. Claim. skip locked: a nudge and the sweep running together never take the same row.
  return query
  with picked as (
    select o.id
      from public.push_outbox o
     where o.status = 'queued' and o.send_after <= now()
     order by o.send_after
     limit p_limit
     for update skip locked
  ),
  claimed as (
    update public.push_outbox o
       set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
      from picked
     where o.id = picked.id
    returning o.id, o.profile_id, o.category, o.variant, o.ref_id, o.item_count, o.send_after
  )
  select c.id, c.profile_id, c.category, c.variant, c.ref_id,
         case when c.category = 'forum_replies'
              then (select r.thread_id from public.forum_replies r where r.id = c.ref_id)
              else c.ref_id end,
         c.item_count,
         coalesce(b.badge, 0),
         coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint,
                                                       'p256dh', s.p256dh, 'auth', s.auth)
                                    order by s.created_at)
                     from public.push_subscriptions s where s.profile_id = c.profile_id), '[]'::jsonb)
    from claimed c
    left join lateral portal.badge_counts(array[c.profile_id]) b on true
   order by c.send_after;
end;
$$;

-- p_results: [{ id, outcome: sent | retry | dead | release,
--               devices: [{ id, result: delivered | gone | failed | device_failed | config, status }] }]
-- Only rows still in sending are finished. Only device_failed (an FCM 403)
-- adds to failure_count; failed stamps last_failure_at and nothing more. Every device update or delete is
-- limited to the outbox row's recipient, so a wrong id can't touch anyone
-- else's device. config is a server fault and never counts against a device.
-- release hands back a row the drain claimed but never started (its time ran
-- out): queued again, the claim's attempt refunded, send_after kept, and its
-- devices ignored, so a backlog can never kill a row that was never sent.
create function portal.finish_push(p_results jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_dev jsonb;
  v_id uuid;
  v_outcome text;
  v_devices jsonb;
  v_profile uuid;
  v_attempts smallint;
  v_last jsonb;
  v_status smallint;
  v_sub uuid;
  v_failures smallint;
begin
  if p_results is null or jsonb_typeof(p_results) <> 'array' then
    raise exception 'results must be an array' using errcode = '22023';
  end if;

  for v_item in select e from jsonb_array_elements(p_results) as t(e) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'result not valid' using errcode = '22023';
    end if;
    v_id := (v_item ->> 'id')::uuid;
    v_outcome := v_item ->> 'outcome';
    v_devices := coalesce(v_item -> 'devices', '[]'::jsonb);
    if v_outcome is null or v_outcome not in ('sent', 'retry', 'dead', 'release') or jsonb_typeof(v_devices) <> 'array' then
      raise exception 'result not valid' using errcode = '22023';
    end if;

    select o.profile_id, o.attempts into v_profile, v_attempts
      from public.push_outbox o
     where o.id = v_id and o.status = 'sending'
     for update;
    if not found then
      continue;
    end if;

    if v_outcome = 'release' then
      update public.push_outbox o
         set status = 'queued', attempts = greatest(o.attempts - 1, 0)
       where o.id = v_id;
      continue;
    end if;

    v_last := v_devices -> -1 -> 'status';
    v_status := case when jsonb_typeof(v_last) = 'number' and (v_last #>> '{}')::numeric between 0 and 999
                     then (v_last #>> '{}')::numeric::smallint end;

    if v_outcome = 'sent' then
      update public.push_outbox o
         set status = 'sent', sent_at = now(), last_status = v_status
       where o.id = v_id;
    elsif v_outcome = 'retry' and v_attempts < 5 then
      update public.push_outbox o
         set status = 'queued',
             send_after = now() + make_interval(mins => power(2, v_attempts)::int),
             last_status = v_status
       where o.id = v_id;
    else
      update public.push_outbox o
         set status = 'dead', last_status = v_status
       where o.id = v_id;
    end if;

    for v_dev in select e from jsonb_array_elements(v_devices) as t(e) loop
      if jsonb_typeof(v_dev) <> 'object' then
        raise exception 'device result not valid' using errcode = '22023';
      end if;
      v_sub := (v_dev ->> 'id')::uuid;
      case v_dev ->> 'result'
        when 'delivered' then
          update public.push_subscriptions s
             set last_success_at = now(), failure_count = 0
           where s.id = v_sub and s.profile_id = v_profile;
        when 'failed' then
          -- An ordinary failure (retry, too big) is stamped but never counts against the device.
          update public.push_subscriptions s
             set last_failure_at = now()
           where s.id = v_sub and s.profile_id = v_profile;
        when 'device_failed' then
          -- A delivery resets failure_count, so five here means five with no success since.
          update public.push_subscriptions s
             set failure_count = least(s.failure_count + 1, 32767), last_failure_at = now()
           where s.id = v_sub and s.profile_id = v_profile
          returning s.failure_count into v_failures;
          if found and v_failures >= 5 then
            delete from public.push_subscriptions s where s.id = v_sub and s.profile_id = v_profile;
          end if;
        when 'gone' then
          delete from public.push_subscriptions s where s.id = v_sub and s.profile_id = v_profile;
        when 'config' then
          null;
        else
          raise exception 'device result not valid' using errcode = '22023';
      end case;
    end loop;
  end loop;
end;
$$;

-- Pruning -----------------------------------------------------------------------
-- A subscription goes when neither a visit nor a delivery has been seen for 60
-- days (iOS can drop one without telling anyone).
create function portal.prune_push()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_outbox int;
  v_subs int;
begin
  delete from public.push_outbox o where o.created_at < now() - interval '30 days';
  get diagnostics v_outbox = row_count;
  delete from public.push_subscriptions s
   where greatest(s.last_seen_at, coalesce(s.last_success_at, s.last_seen_at)) < now() - interval '60 days';
  get diagnostics v_subs = row_count;
  return jsonb_build_object('outbox', v_outbox, 'subscriptions', v_subs);
end;
$$;

-- Privileges --------------------------------------------------------------------
revoke all on function portal.enqueue_push(uuid[], uuid, public.push_category, text, uuid, smallint, text)
  from public, anon, authenticated, service_role;
revoke all on function portal.push_on_post() from public, anon, authenticated, service_role;
revoke all on function portal.push_on_forum_reply() from public, anon, authenticated, service_role;
revoke all on function portal.push_on_event_decision() from public, anon, authenticated, service_role;
revoke all on function portal.push_on_plan_comment() from public, anon, authenticated, service_role;
revoke all on function portal.push_on_plan_status() from public, anon, authenticated, service_role;
revoke all on function portal.push_on_signup_confirmed() from public, anon, authenticated, service_role;
revoke all on function portal.drop_push_on_status_change() from public, anon, authenticated, service_role;
revoke all on function portal.queue_birthday_pushes(timestamptz) from public, anon, authenticated, service_role;
revoke all on function portal.queue_test_push() from public, anon, authenticated, service_role;
revoke all on function portal.push_due() from public, anon, authenticated, service_role;
revoke all on function portal.skip_due_push() from public, anon, authenticated, service_role;
revoke all on function portal.claim_push_batch(int, timestamptz) from public, anon, authenticated, service_role;
revoke all on function portal.finish_push(jsonb) from public, anon, authenticated, service_role;
revoke all on function portal.prune_push() from public, anon, authenticated, service_role;

grant execute on function portal.enqueue_push(uuid[], uuid, public.push_category, text, uuid, smallint, text)
  to service_role;
grant execute on function portal.queue_birthday_pushes(timestamptz) to service_role;
grant execute on function portal.queue_test_push() to authenticated, service_role;
grant execute on function portal.push_due() to service_role;
grant execute on function portal.skip_due_push() to service_role;
grant execute on function portal.claim_push_batch(int, timestamptz) to service_role;
grant execute on function portal.finish_push(jsonb) to service_role;
grant execute on function portal.prune_push() to service_role;

-- Schedule ----------------------------------------------------------------------
-- pg_cron runs in UTC; cron.schedule() upserts by job name. After pushing,
-- confirm on the hosted database:
--   select jobname, schedule from cron.job where jobname like 'portal-push-%';
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('portal-push-birthdays', '0 * * * *', 'select portal.queue_birthday_pushes()');
    perform cron.schedule('portal-push-prune', '30 8 * * *', 'select portal.prune_push()');
  else
    raise warning 'pg_cron is not available here; portal-push-birthdays and portal-push-prune were not scheduled';
  end if;
end
$$;
