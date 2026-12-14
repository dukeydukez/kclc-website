-- KCLC staff portal: forum reactions.
--
-- Access model
--   * One row per person, post and reaction. A post is a thread's opening post
--     (thread_id) or a reply (reply_id), never both.
--   * The five reactions are fixed: heart, praying hands, thumbs up, raised
--     hands, laughing. The three hands may carry one of the five Unicode skin
--     tone modifiers (U+1F3FB..U+1F3FF); null is the default yellow. Counts and
--     uniqueness go by the base emoji, so a person can't add the same hand
--     twice in two tones.
--   * Approved people read reactions on any post they can see (the forum's own
--     can_see_thread / can_see_reply). They add and remove only their own, and
--     only on a live post: a removed thread or reply, or a reply in a removed
--     thread, takes no new reactions, for admins too.
--   * No update: changing a reaction is remove and add.
--   * The restrictive portal.mfa_satisfied() gate, like every forum table.

create table public.forum_reactions (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid references public.forum_threads (id) on delete cascade,
  reply_id uuid references public.forum_replies (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- Heart is U+2764 U+FE0F (the emoji presentation), the others one code point.
  emoji text not null check (emoji in (U&'\2764\FE0F', U&'\+01F64F', U&'\+01F44D', U&'\+01F64C', U&'\+01F602')),
  skin_tone text check (skin_tone in (U&'\+01F3FB', U&'\+01F3FC', U&'\+01F3FD', U&'\+01F3FE', U&'\+01F3FF')),
  created_at timestamptz not null default now(),
  constraint forum_reactions_one_target check (num_nonnulls(thread_id, reply_id) = 1),
  constraint forum_reactions_tone_on_hands check (
    skin_tone is null or emoji in (U&'\+01F64F', U&'\+01F44D', U&'\+01F64C')
  )
);

create unique index forum_reactions_thread_user_emoji_key
  on public.forum_reactions (thread_id, user_id, emoji) where thread_id is not null;
create unique index forum_reactions_reply_user_emoji_key
  on public.forum_reactions (reply_id, user_id, emoji) where reply_id is not null;
create index forum_reactions_user_idx on public.forum_reactions (user_id);

-- Table privileges -----------------------------------------------------------
revoke all on public.forum_reactions from public, anon, authenticated;
grant select, insert, delete on public.forum_reactions to authenticated;
grant all on public.forum_reactions to service_role;

-- Row level security ---------------------------------------------------------
alter table public.forum_reactions enable row level security;

create policy forum_reactions_mfa_gate on public.forum_reactions as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));

create policy forum_reactions_select on public.forum_reactions
  for select to authenticated
  using (
    (select portal.is_approved())
    and (
      (thread_id is not null and portal.can_see_thread(thread_id))
      or (reply_id is not null and portal.can_see_reply(reply_id))
    )
  );

-- The live-post subqueries run under the caller's RLS on the forum tables,
-- which already hide removed posts from staff; the removed_at tests keep
-- admins (who can see removed posts) from reacting to them too.
create policy forum_reactions_insert on public.forum_reactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select portal.is_approved())
    and (
      (
        thread_id is not null
        and portal.can_see_thread(thread_id)
        and exists (
          select 1 from public.forum_threads t
          where t.id = forum_reactions.thread_id and t.removed_at is null
        )
      )
      or (
        reply_id is not null
        and portal.can_see_reply(reply_id)
        and exists (
          select 1
          from public.forum_replies r
          join public.forum_threads t on t.id = r.thread_id
          where r.id = forum_reactions.reply_id and r.removed_at is null and t.removed_at is null
        )
      )
    )
  );

create policy forum_reactions_delete on public.forum_reactions
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select portal.is_approved()));
