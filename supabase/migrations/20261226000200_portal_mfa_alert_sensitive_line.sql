-- Email 1 (an authenticator was added) says "it can't open sensitive folders
-- until a day has passed" only to people who can open one: an approved super
-- admin, or an approved member of a ministry that has a sensitive folder.
-- Dwayne's decision, kclc/LEDGER.md entry "2026-12-16 20:00". The answer is
-- frozen in the outbox row when the alert is queued, like the person's name.

alter table portal.security_alert_outbox add column person_opens_sensitive boolean;

-- Rows already queued get the answer as of now; nothing else sees them.
update portal.security_alert_outbox o
   set person_opens_sensitive = coalesce((
         select p.status = 'approved'
                and (p.church_role = 'super_admin'
                     or exists (select 1
                                  from public.ministry_members m
                                  join public.folders f on f.ministry_id = m.ministry_id and f.sensitive
                                 where m.profile_id = p.id))
           from public.profiles p where p.id = o.profile_id), false);

alter table portal.security_alert_outbox alter column person_opens_sensitive set not null;
alter table portal.security_alert_outbox alter column person_opens_sensitive set default false;

create or replace function portal.queue_security_alert(
  p_profile uuid, p_event text, p_factor_type text, p_dedupe text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_emailed boolean;
begin
  perform pg_advisory_xact_lock(hashtext('security-alert:' || p_profile::text));
  if exists (select 1 from portal.security_alert_outbox o where o.dedupe_key = p_dedupe) then
    return;
  end if;

  -- Sent rows are deleted, so the hourly cap counts audit rows, not the outbox.
  v_emailed := (
    select count(*) from public.audit_log a
     where a.target_id = p_profile
       and a.action in ('mfa.factor_added', 'mfa.factor_removed', 'mfa.factor_unledgered')
       and a.created_at > now() - interval '1 hour'
       and coalesce(a.detail ->> 'emailed', 'true') = 'true'
  ) < 3;

  insert into public.audit_log (action, target_type, target_id, detail)
  values ('mfa.' || p_event, 'profile', p_profile,
          jsonb_build_object('factor_type', p_factor_type, 'emailed', v_emailed));

  if v_emailed then
    -- Whether the person can open a sensitive folder is frozen here, like the
    -- name, so a retry sends the same email: an approved super admin, or an
    -- approved member of a ministry that has a sensitive folder (the rule
    -- portal.my_access() uses for sensitive_member).
    insert into portal.security_alert_outbox (profile_id, event, factor_type, dedupe_key, person_name, person_opens_sensitive)
    values (p_profile, p_event, p_factor_type, p_dedupe,
            left((select p.full_name from public.profiles p where p.id = p_profile), 200),
            coalesce((select p.status = 'approved'
                             and (p.church_role = 'super_admin'
                                  or exists (select 1
                                               from public.ministry_members m
                                               join public.folders f on f.ministry_id = m.ministry_id and f.sensitive
                                              where m.profile_id = p.id))
                        from public.profiles p where p.id = p_profile), false))
    on conflict (dedupe_key) do nothing;
  end if;
end;
$$;

drop function portal.claim_security_alerts(int);
create function portal.claim_security_alerts(p_limit int)
returns table (
  id uuid, event text, factor_type text, occurred_at timestamptz,
  person_email text, person_name text, admin_emails text[], person_opens_sensitive boolean
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'limit out of range' using errcode = '22023';
  end if;

  update portal.security_alert_outbox o
     set status = 'queued'
   where o.id in (select x.id from portal.security_alert_outbox x
                   where x.status = 'sending' and x.claimed_at < now() - interval '5 minutes'
                   for update skip locked);

  return query
  with ranked as (
    -- Each person's oldest alert first, then their next, so no one's backlog
    -- holds up anyone else's.
    select o.id
      from (select x.id, x.created_at,
                   row_number() over (partition by x.profile_id order by x.created_at) as turn
              from portal.security_alert_outbox x
             where x.status = 'queued' and x.send_after <= now()) o
     order by o.turn, o.created_at
     limit p_limit
  ),
  picked as (
    select o.id
      from portal.security_alert_outbox o
     where o.id in (select r.id from ranked r)
       and o.status = 'queued'
     for update skip locked
  ),
  claimed as (
    update portal.security_alert_outbox o
       set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
      from picked
     where o.id = picked.id
    returning o.id, o.profile_id, o.event, o.factor_type, o.occurred_at, o.created_at, o.person_name, o.person_opens_sensitive
  )
  select c.id, c.event, c.factor_type, c.occurred_at,
         nullif((select u.email from auth.users u where u.id = c.profile_id), '')::text,
         nullif(c.person_name, '')::text,
         array(select p.email from public.profiles p
                where p.church_role = 'super_admin' and p.status = 'approved'
                  and p.id <> c.profile_id and p.email <> ''
                order by p.email),
         c.person_opens_sensitive
    from claimed c
   order by c.created_at;
end;
$$;

revoke all on function portal.queue_security_alert(uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function portal.claim_security_alerts(int) from public, anon, authenticated, service_role;
grant execute on function portal.claim_security_alerts(int) to service_role;
