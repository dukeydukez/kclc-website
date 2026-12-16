-- Durable throttles for the public contact form (/api/contact) and newsletter
-- sign-up (/api/subscribe), on the same log and function as the portal's auth
-- forms (20261222000100_portal_auth_throttle.sql).
--
-- Both are keyed per IP (an HMAC computed by the server, as before) and allow
-- 5 attempts an hour. The auth actions keep their limits. prune_logs() already
-- clears portal.auth_attempt_log after a day, so it needs no change.

alter table portal.auth_attempt_log
  drop constraint auth_attempt_log_action_check;
alter table portal.auth_attempt_log
  add constraint auth_attempt_log_action_check
  check (action in ('signup', 'signin', 'signin_ip', 'magic_link', 'reset', 'contact', 'subscribe'));

-- Same body as before, with the two new actions in the limit table.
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

-- create or replace keeps the existing grants; restated so this file reads alone.
revoke all on function portal.record_auth_attempt(text, text) from public, anon, authenticated;
grant execute on function portal.record_auth_attempt(text, text) to service_role;
