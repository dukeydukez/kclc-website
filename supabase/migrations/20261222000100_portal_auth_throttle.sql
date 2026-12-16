-- Durable throttles for the portal's sign-up, sign-in, magic-link and reset
-- forms. They replace the in-memory allowRequest() counters, which each Vercel
-- instance kept separately and a cold start reset.
--
-- portal.auth_attempt_log holds one row per allowed attempt: the action and a
-- key hash. The server computes the hash (HMAC-SHA-256, hex) from the client IP
-- (IPv6 collapsed to its /64) and, for sign-in, magic link and reset, the
-- normalized email. 'signin_ip' is a second sign-in count keyed on the IP
-- alone, so one address can't try many accounts. Sign-up allows 20 an hour
-- per IP and is counted only after Turnstile passes, so staff on the shared
-- church Wi-Fi aren't locked out. No raw email or
-- IP reaches the database; the check constraint refuses anything that isn't a
-- 64-character lowercase hex digest.
--
-- portal.record_auth_attempt() is the only way in, and only the service role
-- may call it (the server actions use the admin client). The limits are fixed
-- here, as in record_contact and record_announcement; the caller passes only
-- the action and the key hash.
--
-- portal.prune_logs() is re-created with every delete it already ran, plus a
-- day of auth attempts (longest limit window: 1 hour).

create table portal.auth_attempt_log (
  id bigint generated always as identity primary key,
  action text not null check (action in ('signup', 'signin', 'signin_ip', 'magic_link', 'reset')),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  attempted_at timestamptz not null default now()
);

create index auth_attempt_log_action_key_idx
  on portal.auth_attempt_log (action, key_hash, attempted_at desc);

alter table portal.auth_attempt_log enable row level security;
revoke all on portal.auth_attempt_log from public, anon, authenticated;
grant select, delete on portal.auth_attempt_log to service_role;

-- True, and one row logged, when this action and key have fewer attempts in the
-- last hour than the action's limit. Otherwise false and nothing logged, the
-- same as the in-memory counter it replaces. Raises on an unknown action or a
-- key that isn't a hash, so a caller bug can't store raw values or skip the limit.
create function portal.record_auth_attempt(p_action text, p_key_hash text)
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
  end;
  if max_attempts is null then
    raise exception 'unknown auth throttle action' using errcode = '22023';
  end if;
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'auth throttle key must be a hex SHA-256 digest' using errcode = '22023';
  end if;

  -- The lock serializes calls for one action and key until commit. Under READ
  -- COMMITTED (PostgREST's default) the count below then sees the earlier
  -- call's row, so two concurrent attempts can't both take the last slot.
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

revoke all on function portal.record_auth_attempt(text, text) from public, anon, authenticated;
grant execute on function portal.record_auth_attempt(text, text) to service_role;

-- The forum migration's deletes plus a day of auth attempts (limit window: 1 hour).
create or replace function portal.prune_logs()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  delete from portal.contact_log where sent_at < now() - interval '1 day';
  delete from portal.announcement_log where sent_at < now() - interval '2 days';
  delete from portal.upload_log where uploaded_at < now() - interval '1 day';
  delete from portal.forum_log where posted_at < now() - interval '1 day';
  delete from portal.auth_attempt_log where attempted_at < now() - interval '1 day';
end
$$;

-- create or replace keeps the existing grants; restated so this file reads alone.
revoke all on function portal.prune_logs() from public, anon, authenticated;
grant execute on function portal.prune_logs() to service_role;
