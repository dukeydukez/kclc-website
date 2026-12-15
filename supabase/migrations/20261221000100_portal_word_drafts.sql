-- KCLC staff portal: drafts for "The Word This Week" forum post
-- (spec docs/superpowers/specs/2026-12-15-word-this-week-design.md, sections 3 and 4).
--
-- Access model
--   * A Mac job stores one draft per Sunday through a service-role route.
--     No signed-in role inserts, updates or deletes a draft directly.
--   * Only an admin at aal2 (portal.is_admin() and portal.session_aal2())
--     reads drafts. Everyone else sees none.
--   * An admin at aal2 decides a draft through two security definer RPCs:
--     public.publish_word_draft posts it to the forum's General category as
--     that admin and marks it posted; public.skip_word_draft marks it skipped.
--     A posted or skipped draft is final. Publishing again returns the same
--     thread, so a second press does nothing.
--   * A decided (posted or skipped) row is frozen by a before update or
--     delete trigger, for every role, so the service role's draft door can
--     never reopen, overwrite or delete it (a delete would free the
--     service_date for a fresh draft). The service role has no delete grant
--     either; a waiting draft can still be deleted by a trusted writer. The only changes let through are
--     the foreign keys' set nulls: thread_id going to null when the forum thread is hard-deleted, and
--     decided_by going to null when the deciding admin's account is deleted (alone or together).
--   * RPC errors the app maps on: 'not allowed' (42501), 'already decided'
--     (55000), 'draft not found' (P0002), and the title/body limits (23514).

-- 1. Table -----------------------------------------------------------------------
create table public.word_drafts (
  id uuid primary key default gen_random_uuid(),
  service_date date not null unique,
  title text not null,
  body text not null,
  summary text,
  flags jsonb not null default '[]'::jsonb,
  video_url text,
  preacher text,
  status text not null default 'draft' check (status in ('draft', 'posted', 'skipped')),
  thread_id uuid references public.forum_threads (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reminded_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz
);

-- Runs as the caller; it doesn't read anything, so no security definer.
create function portal.guard_word_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('posted', 'skipped') then
      raise exception 'already decided' using errcode = '55000';
    end if;
    return old;
  end if;

  if old.status in ('posted', 'skipped') then
    -- Only thread_id and decided_by going to null (the foreign keys' set nulls), with nothing else changed.
    if (new.thread_id is null or new.thread_id is not distinct from old.thread_id)
       and (new.decided_by is null or new.decided_by is not distinct from old.decided_by)
       and (new.thread_id is distinct from old.thread_id or new.decided_by is distinct from old.decided_by)
       and (to_jsonb(new) - 'thread_id' - 'decided_by') = (to_jsonb(old) - 'thread_id' - 'decided_by') then
      return new;
    end if;
    raise exception 'already decided' using errcode = '55000';
  end if;
  return new;
end
$$;

create trigger guard_word_draft
  before update or delete on public.word_drafts
  for each row execute function portal.guard_word_draft();

-- One clock for updated_at, meaning "content last changed": the database
-- stamps a waiting draft when anything besides reminded_at and updated_at
-- changes, whatever the writer sends. Recording a reminder alone leaves it, so
-- the reminder can compare updated_at > reminded_at. A decided row keeps its
-- stamp, so the thread_id and decided_by set-nulls that guard_word_draft lets
-- through change nothing else.
-- Before triggers fire in name order: guard_word_draft runs first and compares
-- the row as the writer sent it; stamp_word_draft (s after g) runs second.
create function portal.stamp_word_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'draft'
     and (to_jsonb(new) - 'reminded_at' - 'updated_at') is distinct from (to_jsonb(old) - 'reminded_at' - 'updated_at') then
    new.updated_at := now();
  end if;
  return new;
end
$$;

create trigger stamp_word_draft
  before update on public.word_drafts
  for each row execute function portal.stamp_word_draft();

-- 2. RPCs ------------------------------------------------------------------------

-- Posts the draft to General as the calling admin and returns the thread id.
-- Already posted: returns the existing thread id, or refuses when that thread
-- was hard-deleted. Skipped: refuses. The body is checked trimmed but stored
-- as typed.
-- Runs as the definer, so the forum thread guard treats the insert as a
-- trusted write and keeps the author_id given here (the caller).
create function public.publish_word_draft(draft_id uuid, new_title text, new_body text)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  clean_title text := btrim(coalesce(new_title, ''), E' \t\r\n');
  current_status text;
  current_thread uuid;
  thread uuid;
begin
  if me is null or not (portal.is_admin() and portal.session_aal2()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select d.status, d.thread_id into current_status, current_thread
  from public.word_drafts d
  where d.id = draft_id
  for update;

  if not found then
    raise exception 'draft not found' using errcode = 'P0002';
  end if;
  if current_status = 'posted' and current_thread is not null then
    return current_thread;
  end if;
  if current_status <> 'draft' then
    raise exception 'already decided' using errcode = '55000';
  end if;

  if char_length(clean_title) not between 3 and 120 then
    raise exception 'title must be 3 to 120 characters' using errcode = '23514';
  end if;
  if char_length(btrim(coalesce(new_body, ''), E' \t\r\n')) not between 1 and 10000 then
    raise exception 'body must be 1 to 10000 characters' using errcode = '23514';
  end if;

  insert into public.forum_threads (category, title, body, author_id)
  values ('general', clean_title, new_body, me)
  returning id into thread;

  update public.word_drafts
  set title = clean_title,
      body = new_body,
      status = 'posted',
      thread_id = thread,
      decided_by = me,
      decided_at = now(),
      updated_at = now()
  where id = draft_id;

  return thread;
end
$$;

-- Marks the draft skipped. Skipping a skipped draft changes nothing; a posted
-- draft refuses.
create function public.skip_word_draft(draft_id uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  current_status text;
begin
  if me is null or not (portal.is_admin() and portal.session_aal2()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select d.status into current_status
  from public.word_drafts d
  where d.id = draft_id
  for update;

  if not found then
    raise exception 'draft not found' using errcode = 'P0002';
  end if;
  if current_status = 'skipped' then
    return;
  end if;
  if current_status = 'posted' then
    raise exception 'already decided' using errcode = '55000';
  end if;

  update public.word_drafts
  set status = 'skipped',
      decided_by = me,
      decided_at = now(),
      updated_at = now()
  where id = draft_id;
end
$$;

-- 3. Function privileges -----------------------------------------------------------
revoke all on function portal.guard_word_draft() from public, anon, authenticated;
revoke all on function portal.stamp_word_draft() from public, anon, authenticated;

revoke all on function
  public.publish_word_draft(uuid, text, text),
  public.skip_word_draft(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.publish_word_draft(uuid, text, text),
  public.skip_word_draft(uuid)
to authenticated;

-- 4. Table privileges and row level security ----------------------------------------
revoke all on public.word_drafts from public, anon, authenticated, service_role;
grant select on public.word_drafts to authenticated;
grant select, insert, update on public.word_drafts to service_role;

alter table public.word_drafts enable row level security;

create policy word_drafts_mfa_gate on public.word_drafts as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

-- Read only. Every write goes through the RPCs above or the service role.
create policy word_drafts_select on public.word_drafts
  for select to authenticated
  using ((select portal.is_admin() and portal.session_aal2()));
