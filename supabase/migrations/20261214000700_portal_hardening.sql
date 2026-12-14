-- KCLC staff portal: hardening before launch (Task 15a).
--
-- 1. portal.event_owner_contact is dropped. A leader could flip an event's
--    status through PostgREST and then read the owner's email for ten minutes.
--    The approve/decline action now re-reads its own decision as the user and
--    only then reads the owner's address server-side with the service role.
-- 2. stamp_post: changing `pinned` needs an admin, or the lead of the post's
--    ministry. Church-wide posts are pinned by admins only.
-- 3. portal.announcement_log + portal.record_announcement(): a durable
--    "3 church-wide posts per rolling 24 hours per sender" limit, because a
--    church-wide post emails everyone who opted in.
-- 4. portal.record_contact is re-created unchanged apart from a comment on
--    the READ COMMITTED assumption behind its lock.
-- 5. portal.prune_logs(): deletes old rate-limit rows. service_role only.
--    Scheduling (pg_cron on Pro) is on the launch checklist, not here.
-- 6. Storage: an uploader may delete their own object in portal-files while
--    no files row points at it, so a failed upload can clean up after itself.

-- 1 ---------------------------------------------------------------------------
drop function portal.event_owner_contact(uuid);

-- 2 ---------------------------------------------------------------------------
-- Same body as the Task 3 version plus the pin rule. Runs as the caller (no
-- security definer) so current_user tells API roles apart; the service role
-- and migrations are trusted.
create or replace function portal.stamp_post()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    if api then
      new.created_at := now();
      new.edited_at := null;
      if new.pinned and not portal.can_pin(new.ministry_id) then
        raise exception 'only an admin or the ministry lead can pin updates' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if api then
    if new.author_id is distinct from old.author_id
       or new.created_at is distinct from old.created_at then
      raise exception 'post author and created date are read-only' using errcode = '42501';
    end if;
    if new.ministry_id is distinct from old.ministry_id
       and not portal.can_post_to(new.ministry_id) then
      raise exception 'you cannot post to that ministry' using errcode = '42501';
    end if;
    if new.pinned is distinct from old.pinned
       and not portal.can_pin(old.ministry_id) then
      raise exception 'only an admin or the ministry lead can pin updates' using errcode = '42501';
    end if;
    -- A pinned post that moves, or is pinned while moving, must be pinnable
    -- where it lands too: a lead can't carry a pin into church-wide.
    if new.pinned
       and (new.pinned is distinct from old.pinned or new.ministry_id is distinct from old.ministry_id)
       and not portal.can_pin(new.ministry_id) then
      raise exception 'only an admin or the ministry lead can pin updates' using errcode = '42501';
    end if;
  end if;

  if new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.priority is distinct from old.priority then
    new.edited_at := now();
  elsif api then
    new.edited_at := old.edited_at;
  end if;

  return new;
end
$$;

-- Admins pin anything. A ministry's lead pins that ministry's posts.
-- Church-wide posts (ministry null) are admin only.
create function portal.can_pin(ministry uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_admin()
      or (ministry is not null and portal.is_lead(ministry))
$$;

revoke all on function portal.can_pin(uuid) from public, anon, authenticated;
grant execute on function portal.can_pin(uuid) to authenticated, service_role;

-- 3 ---------------------------------------------------------------------------
create table portal.announcement_log (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now()
);

create index announcement_log_sender_sent_idx on portal.announcement_log (sender_id, sent_at desc);

alter table portal.announcement_log enable row level security;
revoke all on portal.announcement_log from public, anon, authenticated;
grant select, delete on portal.announcement_log to service_role;

-- True, and one row logged, only when the caller is approved leadership or an
-- admin past the two-factor gate and has logged fewer than 3 church-wide posts
-- in the last 24 hours. Otherwise false and nothing logged. The limits are
-- fixed here; the caller passes nothing. A row is written before the post and
-- its email, so a post that then fails still counts toward the limit.
create function portal.record_announcement()
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  recent integer;
begin
  if me is null then
    return false;
  end if;
  if not portal.is_leadership() or not portal.mfa_satisfied() then
    return false;
  end if;

  -- The lock serializes one sender's calls until commit. Under READ COMMITTED
  -- (PostgREST's default) the count below then sees the earlier call's row; a
  -- REPEATABLE READ or SERIALIZABLE snapshot taken before the lock would not.
  perform pg_advisory_xact_lock(hashtext('portal.announcement_log:' || me::text));

  select count(*) into recent
  from portal.announcement_log l
  where l.sender_id = me and l.sent_at > now() - interval '24 hours';
  if recent >= 3 then
    return false;
  end if;

  insert into portal.announcement_log (sender_id) values (me);
  return true;
end
$$;

revoke all on function portal.record_announcement() from public, anon, authenticated;
grant execute on function portal.record_announcement() to authenticated, service_role;

-- 4 ---------------------------------------------------------------------------
create or replace function portal.record_contact(p_to uuid)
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

  -- This lock only works under READ COMMITTED (PostgREST's default), where the count below sees rows committed while we waited.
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

-- create or replace keeps the existing grants; restated so this file reads alone.
revoke all on function portal.record_contact(uuid) from public, anon, authenticated;
grant execute on function portal.record_contact(uuid) to authenticated, service_role;

-- 5 ---------------------------------------------------------------------------
-- Rows past their window no longer count toward any limit. Keeps a day of
-- contacts (limit window: 1 hour) and two days of announcements (24 hours).
create function portal.prune_logs()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  delete from portal.contact_log where sent_at < now() - interval '1 day';
  delete from portal.announcement_log where sent_at < now() - interval '2 days';
end
$$;

revoke all on function portal.prune_logs() from public, anon, authenticated;
grant execute on function portal.prune_logs() to service_role;

-- 6 ---------------------------------------------------------------------------
-- owner_id is the uploader's id as text (storage's non-deprecated owner
-- column). The app never deletes from storage.objects with SQL; this policy
-- governs the storage API's remove() made as the user.
create policy portal_files_delete_own_orphan on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'portal-files'
    and owner_id = (select auth.uid())::text
    and not portal.file_row_exists(name)
    and (select portal.is_approved())
    and (select portal.mfa_satisfied())
  );
