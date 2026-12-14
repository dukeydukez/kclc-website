-- Super admins edit anyone's forum posts.
--
--   * A super admin at aal2 (portal.is_super_admin() and portal.session_aal2())
--     may change the title, body and category of any live thread and the body
--     of any live reply. Plain admins stay author-only; authors are unchanged.
--   * Removed posts stay frozen: a non-author's title, body or category edit
--     on a removed post is refused until an admin restores it.
--   * author_id and created_at stay read-only. The RLS update policies already
--     let admins at aal2 through, so no policy changes.
--   * edited_at is now also set by a category change, for anyone.
--   * A non-author edit is audited as forum.edit with
--     {"fields": [...], "from_category", "to_category"} (category keys only
--     when it moved). Authors editing their own posts are not audited.
--
-- The two guards and the audit function are replaced whole; their bodies are
-- copied from 20261215000100_portal_forum.sql with only the changes above.

create or replace function portal.guard_forum_thread()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  actor uuid := (select auth.uid());
  admin boolean := portal.is_admin() and portal.session_aal2();
  super_admin boolean := portal.is_super_admin() and portal.session_aal2();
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

    -- The author, or a super admin at aal2 on a live post.
    if (new.title is distinct from old.title
        or new.body is distinct from old.body
        or new.category is distinct from old.category)
       and old.author_id is distinct from actor
       and not (super_admin and old.removed_at is null) then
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

  if new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.category is distinct from old.category then
    new.edited_at := now();
  elsif api then
    new.edited_at := old.edited_at;
  end if;

  return new;
end
$$;

create or replace function portal.guard_forum_reply()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  actor uuid := (select auth.uid());
  admin boolean := portal.is_admin() and portal.session_aal2();
  super_admin boolean := portal.is_super_admin() and portal.session_aal2();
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

    -- The author, or a super admin at aal2 on a live post.
    if new.body is distinct from old.body
       and old.author_id is distinct from actor
       and not (super_admin and old.removed_at is null) then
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

-- Pin, lock, remove and restore are audited, whoever makes them; so is an edit
-- of someone else's post. SECURITY DEFINER because `authenticated` has no
-- insert on audit_log.
create or replace function portal.audit_forum_moderation()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  target text := case tg_table_name when 'forum_threads' then 'forum_thread' else 'forum_reply' end;
  before jsonb;
  after jsonb;
  fields jsonb;
  detail jsonb;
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

  -- An API caller's edit of someone else's post. Trusted writers (no auth.uid())
  -- are left out, as are authors editing their own posts. The rows go through
  -- jsonb because a reply has no title or category field to name.
  if actor is not null and old.author_id is distinct from actor then
    before := to_jsonb(old);
    after := to_jsonb(new);
    select coalesce(jsonb_agg(f order by n), '[]'::jsonb) into fields
    from unnest(array['title', 'body', 'category']) with ordinality as c(f, n)
    where after -> f is distinct from before -> f;
    if jsonb_array_length(fields) > 0 then
      detail := jsonb_build_object('fields', fields);
      if after -> 'category' is distinct from before -> 'category' then
        detail := detail || jsonb_build_object('from_category', before -> 'category', 'to_category', after -> 'category');
      end if;
      insert into public.audit_log (actor_id, action, target_type, target_id, detail)
      values (actor, 'forum.edit', target, new.id, detail);
    end if;
  end if;

  return new;
end
$$;

-- The audit triggers now also fire on content columns. A trigger's column
-- list can't be altered, so they're dropped and recreated.
drop trigger audit_forum_thread_moderation on public.forum_threads;
create trigger audit_forum_thread_moderation
  after update of pinned, locked, removed_at, title, body, category on public.forum_threads
  for each row execute function portal.audit_forum_moderation();

drop trigger audit_forum_reply_moderation on public.forum_replies;
create trigger audit_forum_reply_moderation
  after update of removed_at, body on public.forum_replies
  for each row execute function portal.audit_forum_moderation();
