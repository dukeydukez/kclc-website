-- KCLC staff portal (Phase 2): the staff forum.
--
-- Access model
--   * Every approved person reads the forum and starts threads in every
--     category. Pending, declined and suspended people read nothing.
--   * Removal is soft. A removed thread (and everything under it) or a removed
--     reply disappears for everyone but admins. The author or an admin removes;
--     only an admin restores. Pin and lock are admin only. Admins may still
--     reply in a locked thread; nobody replies in a removed one.
--   * Authors edit their own title and body (edited_at is stamped) until the
--     post is removed. Admins moderate by pinning, locking and removing, not by
--     rewriting.
--   * API callers always own what they insert. Guard triggers run as the
--     caller, like portal.guard_event, so current_user tells API roles apart
--     from trusted writers (definer triggers, service_role, migrations).
--   * 20 threads plus replies per person per rolling hour, enforced in the
--     insert triggers (portal.record_forum_post), so a direct PostgREST insert
--     can't skip it. A refused post raises SQLSTATE 54000.
--   * Pin, lock, remove and restore are audited in public.audit_log.
--   * Every admin power here (moderating, reading removed posts, replying in
--     a locked thread) needs portal.is_admin() and portal.session_aal2(). An
--     admin signed in at aal1 is treated as regular staff.
--   * Attachments live in the private `portal-files` bucket under
--     `forum/<thread_id>/<name>`, at most 5 per thread body or reply, uploaded
--     by that post's author. Storage reads follow the attachment row's
--     visibility (or the uploader, for an orphan), so a guessed path under a
--     removed thread or reply returns nothing. portal.file_row_exists
--     now covers forum_attachments, so the Phase 1 orphan-delete rule can't
--     remove an object a post still links to.
--   * No delete grant for `authenticated` on any forum table.
--   * Every table carries the restrictive portal.mfa_satisfied() gate, and the
--     storage policies include it too.

-- Enums ----------------------------------------------------------------------
create type public.forum_category as enum ('general', 'prayer', 'ideas', 'upcoming', 'help');

-- Tables ---------------------------------------------------------------------
create table public.forum_threads (
  id uuid primary key default gen_random_uuid(),
  category public.forum_category not null,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 20000),
  author_id uuid references public.profiles (id) on delete set null,
  pinned boolean not null default false,
  locked boolean not null default false,
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  last_activity_at timestamptz not null default now()
);

create index forum_threads_activity_idx on public.forum_threads (last_activity_at desc);
create index forum_threads_category_activity_idx on public.forum_threads (category, last_activity_at desc);

create table public.forum_replies (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.forum_threads (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null
);

create index forum_replies_thread_created_idx on public.forum_replies (thread_id, created_at);

create table public.forum_attachments (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.forum_threads (id) on delete cascade,
  reply_id uuid references public.forum_replies (id) on delete cascade,
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 255),
  size_bytes bigint not null check (size_bytes between 0 and 52428800),
  mime text not null check (char_length(mime) <= 255),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Path convention: forum/<thread_id>/<object name>, one level deep.
  check (storage_path ~ ('^forum/' || thread_id::text || '/[^/]+$'))
);

create index forum_attachments_thread_idx on public.forum_attachments (thread_id);
create index forum_attachments_reply_idx on public.forum_attachments (reply_id) where reply_id is not null;

-- Rate limit log -------------------------------------------------------------
create table portal.forum_log (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles (id) on delete cascade,
  posted_at timestamptz not null default now()
);

create index forum_log_author_posted_idx on portal.forum_log (author_id, posted_at desc);

alter table portal.forum_log enable row level security;
revoke all on portal.forum_log from public, anon, authenticated;
grant select, delete on portal.forum_log to service_role;

-- Helpers --------------------------------------------------------------------

-- True, and one row logged, when the caller is approved, past the two-factor
-- gate and has posted fewer than 20 threads plus replies in the last hour.
-- Called by the insert guards before the row lands, so a refused insert
-- rolls the log row back with it.
create function portal.record_forum_post()
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  recent integer;
begin
  if me is null or not portal.is_approved() or not portal.mfa_satisfied() then
    return false;
  end if;

  -- Serializes one author's calls until commit (READ COMMITTED, as record_contact).
  perform pg_advisory_xact_lock(hashtext('portal.forum_log:' || me::text));

  select count(*) into recent
  from portal.forum_log l
  where l.author_id = me and l.posted_at > now() - interval '1 hour';
  if recent >= 20 then
    return false;
  end if;

  insert into portal.forum_log (author_id) values (me);
  return true;
end
$$;

-- Every approved person may start a thread in every category. The category
-- argument keeps the signature stable if a category is ever restricted.
create function portal.can_start_thread(category public.forum_category)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select category is not null and portal.is_approved()
$$;

-- Reads the stored row, so inside an UPDATE's policy check it answers for the
-- row as it was before the update. That's what lets an author remove their own
-- thread: the new row must still pass the SELECT policy, and this says it was
-- visible a moment ago.
create function portal.can_see_thread(thread uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.forum_threads t
    where t.id = thread
      and portal.is_approved()
      and (t.removed_at is null or (portal.is_admin() and portal.session_aal2()))
  )
$$;

-- Same idea for a reply: its thread is visible and it isn't removed (or the
-- caller is an admin).
create function portal.can_see_reply(reply uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.forum_replies r
    where r.id = reply
      and portal.can_see_thread(r.thread_id)
      and (r.removed_at is null or (portal.is_admin() and portal.session_aal2()))
  )
$$;

create function portal.can_reply(thread uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.forum_threads t
    where t.id = thread
      and portal.can_see_thread(t.id)
      and t.removed_at is null
      and (not t.locked or (portal.is_admin() and portal.session_aal2()))
  )
$$;

-- Thread id from a storage object name, or null when the name doesn't follow
-- `forum/<uuid>/<name>`. Null keeps policies from raising on a malformed path.
-- A pure parser like portal.path_folder, so not security definer.
create function portal.forum_path_thread(path text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select case
    when path ~* '^forum/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
      then split_part(path, '/', 2)::uuid
  end
$$;

-- The 0800 version plus forum attachments: an object stays while any row
-- points at it. Still answers only approved callers.
create or replace function portal.file_row_exists(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_approved()
     and (
       exists (select 1 from public.files f where f.storage_path = path)
       or exists (select 1 from public.forum_attachments a where a.storage_path = path)
     )
$$;

-- The 0800 deletes plus a day of forum posts (limit window: 1 hour).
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
end
$$;

-- Triggers -------------------------------------------------------------------

-- Runs as the caller (no security definer) so current_user tells API roles
-- apart; the service role, definer triggers and migrations are trusted.
create function portal.guard_forum_thread()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  actor uuid := (select auth.uid());
  admin boolean := portal.is_admin() and portal.session_aal2();
begin
  if tg_op = 'INSERT' then
    if api then
      new.author_id := actor;
      new.created_at := now();
      new.edited_at := null;
      new.last_activity_at := now();
      new.removed_at := null;
      new.removed_by := null;
      if (new.pinned or new.locked) and not admin then
        raise exception 'only an admin can pin or lock threads' using errcode = '42501';
      end if;
      if not portal.can_start_thread(new.category) then
        raise exception 'you cannot start a thread' using errcode = '42501';
      end if;
      if not portal.record_forum_post() then
        raise exception 'too many forum posts in the last hour' using errcode = '54000';
      end if;
    end if;
    return new;
  end if;

  if api then
    if new.id is distinct from old.id
       or new.author_id is distinct from old.author_id
       or new.created_at is distinct from old.created_at then
      raise exception 'thread author and created date are read-only' using errcode = '42501';
    end if;
    new.last_activity_at := old.last_activity_at;

    -- A removed post is frozen for everyone but admins, so an author can't
    -- rewrite what an admin removed. Restore already needs an admin.
    if old.removed_at is not null and not admin then
      raise exception 'this post has been removed' using errcode = '42501';
    end if;

    if (new.pinned is distinct from old.pinned or new.locked is distinct from old.locked)
       and not admin then
      raise exception 'only an admin can pin or lock threads' using errcode = '42501';
    end if;

    if (new.title is distinct from old.title
        or new.body is distinct from old.body
        or new.category is distinct from old.category)
       and old.author_id is distinct from actor then
      raise exception 'only the author can edit this post' using errcode = '42501';
    end if;
    if new.category is distinct from old.category and not portal.can_start_thread(new.category) then
      raise exception 'you cannot post in that category' using errcode = '42501';
    end if;

    if old.removed_at is null and new.removed_at is not null then
      if old.author_id is distinct from actor and not admin then
        raise exception 'only the author or an admin can remove this post' using errcode = '42501';
      end if;
      new.removed_at := now();
      new.removed_by := actor;
    elsif old.removed_at is not null and new.removed_at is null then
      if not admin then
        raise exception 'only an admin can restore a removed post' using errcode = '42501';
      end if;
      new.removed_by := null;
    else
      new.removed_at := old.removed_at;
      new.removed_by := old.removed_by;
    end if;
  end if;

  if new.title is distinct from old.title or new.body is distinct from old.body then
    new.edited_at := now();
  elsif api then
    new.edited_at := old.edited_at;
  end if;

  return new;
end
$$;

create trigger guard_forum_thread
  before insert or update on public.forum_threads
  for each row execute function portal.guard_forum_thread();

-- Same rules for replies. The locked check reads the thread as the caller, so
-- it only fires for a thread the caller can see; anything else falls through
-- to the generic refusal. The app maps on the exact 'thread is locked' text.
create function portal.guard_forum_reply()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  actor uuid := (select auth.uid());
  admin boolean := portal.is_admin() and portal.session_aal2();
  thread_locked boolean;
begin
  if tg_op = 'INSERT' then
    if api then
      new.author_id := actor;
      new.created_at := now();
      new.edited_at := null;
      new.removed_at := null;
      new.removed_by := null;

      select t.locked into thread_locked
      from public.forum_threads t
      where t.id = new.thread_id and t.removed_at is null;
      if thread_locked and not admin then
        raise exception 'thread is locked' using errcode = '42501';
      end if;
      if not portal.can_reply(new.thread_id) then
        raise exception 'you cannot reply to this thread' using errcode = '42501';
      end if;
      if not portal.record_forum_post() then
        raise exception 'too many forum posts in the last hour' using errcode = '54000';
      end if;
    end if;
    return new;
  end if;

  if api then
    if new.id is distinct from old.id
       or new.thread_id is distinct from old.thread_id
       or new.author_id is distinct from old.author_id
       or new.created_at is distinct from old.created_at then
      raise exception 'reply thread, author and created date are read-only' using errcode = '42501';
    end if;

    -- A removed post is frozen for everyone but admins, so an author can't
    -- rewrite what an admin removed. Restore already needs an admin.
    if old.removed_at is not null and not admin then
      raise exception 'this post has been removed' using errcode = '42501';
    end if;

    if new.body is distinct from old.body and old.author_id is distinct from actor then
      raise exception 'only the author can edit this post' using errcode = '42501';
    end if;

    if old.removed_at is null and new.removed_at is not null then
      if old.author_id is distinct from actor and not admin then
        raise exception 'only the author or an admin can remove this post' using errcode = '42501';
      end if;
      new.removed_at := now();
      new.removed_by := actor;
    elsif old.removed_at is not null and new.removed_at is null then
      if not admin then
        raise exception 'only an admin can restore a removed post' using errcode = '42501';
      end if;
      new.removed_by := null;
    else
      new.removed_at := old.removed_at;
      new.removed_by := old.removed_by;
    end if;
  end if;

  if new.body is distinct from old.body then
    new.edited_at := now();
  elsif api then
    new.edited_at := old.edited_at;
  end if;

  return new;
end
$$;

create trigger guard_forum_reply
  before insert or update on public.forum_replies
  for each row execute function portal.guard_forum_reply();

-- A new reply bumps its thread to the top. SECURITY DEFINER because the
-- replier usually can't update someone else's thread; as a trusted writer the
-- thread guard leaves the bump alone.
create function portal.touch_forum_thread()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.forum_threads set last_activity_at = now() where id = new.thread_id;
  return new;
end
$$;

create trigger touch_forum_thread
  after insert on public.forum_replies
  for each row execute function portal.touch_forum_thread();

-- Pin, lock, remove and restore are audited, whoever makes them. SECURITY
-- DEFINER because `authenticated` has no insert on audit_log.
create function portal.audit_forum_moderation()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  target text := case tg_table_name when 'forum_threads' then 'forum_thread' else 'forum_reply' end;
begin
  if tg_table_name = 'forum_threads' then
    if new.pinned is distinct from old.pinned then
      insert into public.audit_log (actor_id, action, target_type, target_id, detail)
      values (actor, case when new.pinned then 'forum.pin' else 'forum.unpin' end, target, new.id, '{}'::jsonb);
    end if;
    if new.locked is distinct from old.locked then
      insert into public.audit_log (actor_id, action, target_type, target_id, detail)
      values (actor, case when new.locked then 'forum.lock' else 'forum.unlock' end, target, new.id, '{}'::jsonb);
    end if;
  end if;

  if (new.removed_at is null) is distinct from (old.removed_at is null) then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor,
            case when new.removed_at is not null then 'forum.remove' else 'forum.restore' end,
            target, new.id,
            jsonb_build_object('author_id', new.author_id));
  end if;

  return new;
end
$$;

create trigger audit_forum_thread_moderation
  after update of pinned, locked, removed_at on public.forum_threads
  for each row execute function portal.audit_forum_moderation();

create trigger audit_forum_reply_moderation
  after update of removed_at on public.forum_replies
  for each row execute function portal.audit_forum_moderation();

-- At most 5 attachments per thread body or reply, uploaded by that post's
-- author, and a reply's attachment sits under the reply's own thread. Runs as
-- the caller like guard_event; the author can see their own live post, so the
-- lookups below find it.
create function portal.guard_forum_attachment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  post_author uuid;
  attached integer;
begin
  if api then
    new.uploaded_by := (select auth.uid());
    new.created_at := now();
  end if;

  if new.reply_id is null then
    select t.author_id into post_author from public.forum_threads t where t.id = new.thread_id;
  else
    select r.author_id into post_author
    from public.forum_replies r
    where r.id = new.reply_id and r.thread_id = new.thread_id;
  end if;

  if post_author is null or post_author is distinct from new.uploaded_by then
    raise exception 'only the post author can attach files to it' using errcode = '42501';
  end if;

  -- Serializes attachments to one post until commit, so two at once can't both
  -- count four.
  perform pg_advisory_xact_lock(
    hashtext('public.forum_attachments:' || coalesce(new.reply_id, new.thread_id)::text));

  select count(*) into attached
  from public.forum_attachments a
  where a.thread_id = new.thread_id
    and a.reply_id is not distinct from new.reply_id;
  if attached >= 5 then
    raise exception 'a post can have at most 5 attachments' using errcode = '23514';
  end if;

  return new;
end
$$;

create trigger guard_forum_attachment
  before insert on public.forum_attachments
  for each row execute function portal.guard_forum_attachment();

-- Function privileges: revoke first, then grant only what callers need.
-- record_forum_post runs inside the caller-run insert guards, so
-- `authenticated` needs execute; calling it directly only spends the
-- caller's own allowance.
revoke all on function
  portal.record_forum_post(),
  portal.can_start_thread(public.forum_category),
  portal.can_see_thread(uuid),
  portal.can_see_reply(uuid),
  portal.can_reply(uuid),
  portal.forum_path_thread(text),
  portal.file_row_exists(text),
  portal.prune_logs(),
  portal.guard_forum_thread(),
  portal.guard_forum_reply(),
  portal.touch_forum_thread(),
  portal.audit_forum_moderation(),
  portal.guard_forum_attachment()
from public, anon, authenticated;
grant execute on function
  portal.record_forum_post(),
  portal.can_start_thread(public.forum_category),
  portal.can_see_thread(uuid),
  portal.can_see_reply(uuid),
  portal.can_reply(uuid),
  portal.forum_path_thread(text),
  portal.file_row_exists(text)
to authenticated, service_role;
grant execute on function portal.prune_logs() to service_role;

-- Table privileges -----------------------------------------------------------
revoke all on public.forum_threads, public.forum_replies, public.forum_attachments
  from public, anon, authenticated;
grant select, insert, update on public.forum_threads, public.forum_replies to authenticated;
grant select, insert on public.forum_attachments to authenticated;
grant all on public.forum_threads, public.forum_replies, public.forum_attachments to service_role;

-- Row level security ---------------------------------------------------------
alter table public.forum_threads enable row level security;
alter table public.forum_replies enable row level security;
alter table public.forum_attachments enable row level security;

create policy forum_threads_mfa_gate on public.forum_threads as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy forum_replies_mfa_gate on public.forum_replies as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy forum_attachments_mfa_gate on public.forum_attachments as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

-- forum_threads. The can_see_thread(id) branch only matters while an update
-- is being checked (it reads the row as it was); see the helper.
create policy forum_threads_select on public.forum_threads
  for select to authenticated
  using (
    (select portal.is_approved())
    and (removed_at is null or (select portal.is_admin() and portal.session_aal2()) or portal.can_see_thread(id))
  );

create policy forum_threads_insert on public.forum_threads
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and portal.can_start_thread(category)
  );

create policy forum_threads_update on public.forum_threads
  for update to authenticated
  using (
    (author_id = (select auth.uid()) and (select portal.is_approved()))
    or (select portal.is_admin() and portal.session_aal2())
  )
  with check (
    (author_id = (select auth.uid()) and (select portal.is_approved()))
    or (select portal.is_admin() and portal.session_aal2())
  );

-- forum_replies
create policy forum_replies_select on public.forum_replies
  for select to authenticated
  using (
    portal.can_see_thread(thread_id)
    and (removed_at is null or (select portal.is_admin() and portal.session_aal2()) or portal.can_see_reply(id))
  );

create policy forum_replies_insert on public.forum_replies
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and portal.can_reply(thread_id)
  );

create policy forum_replies_update on public.forum_replies
  for update to authenticated
  using (
    (author_id = (select auth.uid()) and (select portal.is_approved()))
    or (select portal.is_admin() and portal.session_aal2())
  )
  with check (
    (author_id = (select auth.uid()) and (select portal.is_approved()))
    or (select portal.is_admin() and portal.session_aal2())
  );

-- forum_attachments: read with the post; added by the post's author while the
-- thread is visible (the guard checks authorship and the per-post limit).
create policy forum_attachments_select on public.forum_attachments
  for select to authenticated
  using (
    portal.can_see_thread(thread_id)
    and (reply_id is null or portal.can_see_reply(reply_id))
  );

create policy forum_attachments_insert on public.forum_attachments
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and portal.can_see_thread(thread_id)
    and (reply_id is null or portal.can_see_reply(reply_id))
  );

-- Storage --------------------------------------------------------------------
-- Forum objects sit in the existing portal-files bucket under forum/<thread>/.
-- Phase 1's folder policies return nothing for these paths (path_folder is
-- null). Deletes go through Phase 1's portal_files_delete_own_orphan, which now
-- waits for the forum_attachments row to go first.
-- An object is readable while an attachment row the caller can see points at
-- it (that subquery runs under the caller's RLS, so a removed reply or thread
-- hides its files too), or by its uploader while the thread is visible to them
-- (an orphan from an unfinished upload, or their own removed reply's file).
create policy portal_forum_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'portal-files'
    and (
      exists (
        select 1 from public.forum_attachments a
        where a.storage_path = objects.name
      )
      or (
        owner_id = (select auth.uid())::text
        and portal.can_see_thread(portal.forum_path_thread(objects.name))
      )
    )
    and (select portal.mfa_satisfied())
  );

create policy portal_forum_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'portal-files'
    and (
      portal.can_reply(portal.forum_path_thread(name))
      or exists (
        select 1 from public.forum_threads t
        where t.id = portal.forum_path_thread(name)
          and t.author_id = (select auth.uid())
          and portal.can_see_thread(t.id)
      )
    )
    and (select portal.mfa_satisfied())
  );
