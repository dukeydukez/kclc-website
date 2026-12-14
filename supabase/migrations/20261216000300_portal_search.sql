-- Portal search: full-text columns on posts and events, and portal.search_portal.
--
-- search_portal is security invoker, so RLS decides what a person can find, the
-- same as the lists: a staff member never finds a leadership-only event. It
-- adds the filters RLS leaves open: declined events, removed threads and
-- removed replies never match (an admin at aal2 can read them, but search
-- still hides them).
--
-- Each section returns up to p_per_section + 1 rows, best match first and then
-- newest, so the app can tell whether there's more. The forum rows follow the
-- same matching rule as portal.search_forum (thread title and body, or a
-- reply), one row per thread.
--
-- The `search` columns are stored generated columns, so no insert, update or
-- trigger writes them. They are never selected by a list query.

alter table public.posts
  add column search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A')
    || setweight(to_tsvector('english', coalesce(body, '')), 'B')
  ) stored;

alter table public.events
  add column search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A')
    || setweight(to_tsvector('english', coalesce(notes, '')), 'B')
  ) stored;

create index posts_search_idx on public.posts using gin (search);
create index events_search_idx on public.events using gin (search);

create function portal.search_portal(p_q text, p_per_section int default 10)
returns table (section public.portal_section, id uuid, title text, at timestamptz, rank real)
language sql stable security invoker
set search_path = ''
as $$
  with q as (
    select websearch_to_tsquery('english', p_q) as tsq,
           least(greatest(coalesce(p_per_section, 10), 1), 50) + 1 as n
  ),
  updates as (
    select 'updates'::public.portal_section as section, p.id, p.title, p.created_at as at,
           ts_rank(p.search, q.tsq) as rank
    from public.posts p, q
    where p.search @@ q.tsq
    order by rank desc, p.created_at desc
    limit (select n from q)
  ),
  calendar as (
    select 'calendar'::public.portal_section as section, e.id, e.title, e.starts_at as at,
           ts_rank(e.search, q.tsq) as rank
    from public.events e, q
    where e.status <> 'declined' and e.search @@ q.tsq
    order by rank desc, e.starts_at desc
    limit (select n from q)
  ),
  hits as (
    select t.id as thread_id, ts_rank(t.search, q.tsq) as rank
    from public.forum_threads t, q
    where t.search @@ q.tsq
    union all
    select r.thread_id, ts_rank(r.search, q.tsq)
    from public.forum_replies r, q
    where r.removed_at is null and r.search @@ q.tsq
  ),
  forum as (
    select 'forum'::public.portal_section as section, t.id, t.title, t.created_at as at,
           max(h.rank) as rank
    from hits h
    join public.forum_threads t on t.id = h.thread_id
    where t.removed_at is null
    group by t.id, t.title, t.created_at
    order by max(h.rank) desc, t.created_at desc
    limit (select n from q)
  )
  select u.section, u.id, u.title, u.at, u.rank from updates u
  union all
  select c.section, c.id, c.title, c.at, c.rank from calendar c
  union all
  select f.section, f.id, f.title, f.at, f.rank from forum f
$$;

revoke all on function portal.search_portal(text, int) from public, anon;
grant execute on function portal.search_portal(text, int) to authenticated;
