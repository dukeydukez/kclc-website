-- Forum search: full-text columns and portal.search_forum.
--
-- search_forum is security invoker, so the forum RLS decides what is
-- searchable, the same as the list: a staff member only finds threads they can
-- already see. Removed replies are excluded explicitly (an admin can read them,
-- but they must not surface a thread). Removed threads follow the list: RLS
-- hides them from staff and shows them to an admin at aal2.
--
-- The `search` columns are stored generated columns, so no insert, update or
-- trigger writes them. They are never selected by a list query.

alter table public.forum_threads
  add column search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A')
    || setweight(to_tsvector('english', coalesce(body, '')), 'B')
  ) stored;

alter table public.forum_replies
  add column search tsvector generated always as (to_tsvector('english', coalesce(body, ''))) stored;

create index forum_threads_search_idx on public.forum_threads using gin (search);
create index forum_replies_search_idx on public.forum_replies using gin (search);

create function portal.search_forum(p_q text)
returns setof uuid
language sql stable security invoker
set search_path = ''
as $$
  with q as (select websearch_to_tsquery('english', p_q) as tsq)
  select m.id
  from (
    select t.id, ts_rank(t.search, q.tsq) as rank, t.created_at
    from public.forum_threads t, q where t.search @@ q.tsq
    union all
    select r.thread_id, ts_rank(r.search, q.tsq), th.created_at
    from public.forum_replies r
    join public.forum_threads th on th.id = r.thread_id, q
    where r.removed_at is null and r.search @@ q.tsq
  ) m
  group by m.id
  order by max(m.rank) desc, max(m.created_at) desc
  -- 200 ids keep the follow-up .in("id", ids) GET near 8 KB; best rank first, then newest.
  limit 200
$$;

revoke all on function portal.search_forum(text) from public, anon;
grant execute on function portal.search_forum(text) to authenticated;
