-- KCLC staff portal: leader directory contacts and the "Contact me" relay.
--
-- portal.directory_contacts() is portal.profile_contact() for every approved
-- person in one call. It calls profile_contact per row, so the visibility rules
-- can't drift apart: same caller gate, same opt-in flags, same self and admin
-- exceptions.
--
-- portal.contact_log is the durable "5 an hour per sender" counter for the
-- relay (serverless instances share no memory). Nobody reads or writes it
-- through the API: RLS is on, there are no policies and no grants to anon or
-- authenticated. portal.record_contact() is the only way in. A row is written
-- before the email goes out, so a failed send still counts toward the limit.

create function portal.directory_contacts()
returns table (profile_id uuid, email text, phone text)
language sql stable security definer
set search_path = ''
as $$
  select p.id, c.email, c.phone
  from public.profiles p
  cross join lateral portal.profile_contact(p.id) c
  where p.status = 'approved'
$$;

create table portal.contact_log (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now()
);

create index contact_log_sender_sent_idx on portal.contact_log (sender_id, sent_at desc);

alter table portal.contact_log enable row level security;
revoke all on portal.contact_log from public, anon, authenticated;
grant select, delete on portal.contact_log to service_role;

-- True, and one row logged, only when the caller is approved and past the
-- two-factor gate, the recipient is another approved person, and the caller
-- has logged fewer than 5 contacts in the last hour. Otherwise false and
-- nothing logged. An advisory lock per sender keeps two simultaneous sends
-- from both slipping in as the fifth.
create function portal.record_contact(p_to uuid)
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  recent integer;
begin
  if me is null or p_to is null or p_to = me then
    return false;
  end if;
  if not portal.is_approved() or not portal.mfa_satisfied() then
    return false;
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_to and p.status = 'approved') then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtext('portal.contact_log:' || me::text));

  select count(*) into recent
  from portal.contact_log l
  where l.sender_id = me and l.sent_at > now() - interval '1 hour';
  if recent >= 5 then
    return false;
  end if;

  insert into portal.contact_log (sender_id, recipient_id) values (me, p_to);
  return true;
end
$$;

revoke all on function portal.directory_contacts() from public, anon, authenticated;
revoke all on function portal.record_contact(uuid) from public, anon, authenticated;
grant execute on function portal.directory_contacts() to authenticated, service_role;
grant execute on function portal.record_contact(uuid) to authenticated, service_role;
