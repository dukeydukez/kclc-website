-- KCLC staff portal: section comments and offline notes on 2027 ministry plans.
--
-- Access model
--   * Visibility follows the plan: leadership, plan approvers and the
--     ministry's approved members read its comments (offline notes included).
--     Nobody else.
--   * Writers: reviewers of the plan (portal.can_review_plan: leadership or
--     approvers, never members of that ministry) and the ministry's approved
--     members (leads included). Only reviewers write offline notes, and an
--     offline note carries the date it was discussed.
--   * section 0 is the whole plan; 1 to 10 are the plan's sections. Replies go
--     one level deep and share their parent's ministry and section. A comment
--     may point at a snapshot of the same ministry's plan.
--   * Comments go only on a plan that exists for a ministry that writes one
--     (55000 'ministry does not write a plan').
--   * Offboarding is never blocked: deleting a profile leaves its comments with
--     author_id and resolved_by null, as the forum does.
--   * A Final plan takes no comments and no resolving until it is reopened.
--   * `authenticated` gets select and a column-limited insert (no id,
--     created_at, resolved_at or resolved_by). No update or delete: resolving
--     goes through portal.resolve_plan_comment, open to the ministry's lead or
--     the comment's author while they can still see the plan.
--   * Errors: 42501 not allowed, 23514 broken comment rule, 55000 plan is
--     final, 22023 invalid argument.

-- 1. Type and table -----------------------------------------------------------
create type public.plan_comment_kind as enum ('comment', 'offline_note');

create table public.plan_comments (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries (id) on delete cascade,
  section smallint not null check (section between 0 and 10),
  parent_id uuid references public.plan_comments (id) on delete cascade,
  snapshot_id uuid references public.plan_snapshots (id) on delete set null,
  kind public.plan_comment_kind not null default 'comment',
  discussed_on date,
  body text not null check (char_length(body) between 1 and 4000),
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  constraint plan_comments_discussed_on_offline_only
    check ((kind = 'offline_note') = (discussed_on is not null))
);

create index plan_comments_ministry_idx on public.plan_comments (ministry_id, section, created_at);
create index plan_comments_parent_idx on public.plan_comments (parent_id) where parent_id is not null;
create index plan_comments_snapshot_idx on public.plan_comments (snapshot_id) where snapshot_id is not null;

-- 2. Insert guard ---------------------------------------------------------------
-- Security definer so it sees the parent, the snapshot and the plan whatever
-- the caller can read, and can lock the plan row against a concurrent Final.
-- Calls through the API carry a user id; the service role's don't, so the
-- caller checks run only when there is one. The structural rules hold for all.
create function portal.guard_plan_comment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  reviewer boolean;
  parent public.plan_comments;
  plan public.ministry_plans;
  writes boolean;
begin
  -- Definer trigger: current_user is the owner here, so API calls are told apart by auth.uid().
  if caller is not null then
    reviewer := portal.can_review_plan(new.ministry_id);
    if not ((reviewer or portal.is_member(new.ministry_id)) and portal.mfa_satisfied())
       or new.author_id is distinct from caller then
      raise exception 'you cannot comment on this plan' using errcode = '42501';
    end if;
    if new.kind = 'offline_note' and not reviewer then
      raise exception 'only reviewers write offline notes' using errcode = '42501';
    end if;
  end if;

  if new.parent_id is not null then
    select * into parent from public.plan_comments where id = new.parent_id;
    if parent.id is null
       or parent.ministry_id <> new.ministry_id
       or parent.section <> new.section then
      raise exception 'a reply must match its comment''s plan and section' using errcode = '23514';
    end if;
    if parent.parent_id is not null then
      raise exception 'replies go one level deep' using errcode = '23514';
    end if;
  end if;

  if new.snapshot_id is not null
     and not exists (select 1 from public.plan_snapshots s
                      where s.id = new.snapshot_id and s.ministry_id = new.ministry_id) then
    raise exception 'snapshot belongs to another plan' using errcode = '23514';
  end if;

  select * into plan from public.ministry_plans p
   where p.ministry_id = new.ministry_id for share;
  select m.writes_plan into writes from public.ministries m where m.id = new.ministry_id;
  if plan.ministry_id is null or writes is not true then
    raise exception 'ministry does not write a plan' using errcode = '55000';
  end if;
  if plan.status = 'final' then
    raise exception 'plan is final' using errcode = '55000';
  end if;

  return new;
end
$$;

create trigger guard_plan_comment
  before insert on public.plan_comments
  for each row execute function portal.guard_plan_comment();

-- 3. Resolve RPC ----------------------------------------------------------------
-- The ministry's lead, or the comment's author while they can still see the
-- plan, marks a comment resolved (true) or open again (false).
create function portal.resolve_plan_comment(p_comment uuid, p_resolved boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  target public.plan_comments;
  plan_status public.plan_status;
begin
  if p_resolved is null then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  select * into target from public.plan_comments where id = p_comment for update;
  if target.id is null
     or not portal.mfa_satisfied()
     or not coalesce(portal.is_lead(target.ministry_id)
                     or (target.author_id = caller
                         and (portal.can_review_plan(target.ministry_id) or portal.is_member(target.ministry_id))),
                     false) then
    raise exception 'you cannot change this comment' using errcode = '42501';
  end if;

  select p.status into plan_status from public.ministry_plans p
   where p.ministry_id = target.ministry_id for share;
  if plan_status = 'final' then
    raise exception 'plan is final' using errcode = '55000';
  end if;

  update public.plan_comments
     set resolved_at = case when p_resolved then coalesce(target.resolved_at, now()) end,
         resolved_by = case when p_resolved then coalesce(target.resolved_by, caller) end
   where id = p_comment;
end
$$;

-- 4. Function privileges ----------------------------------------------------------
revoke all on function
  portal.guard_plan_comment(),
  portal.resolve_plan_comment(uuid, boolean)
from public, anon, authenticated;

grant execute on function portal.resolve_plan_comment(uuid, boolean) to authenticated, service_role;

-- 5. Table privileges and row level security ---------------------------------------
revoke all on public.plan_comments from public, anon, authenticated;
grant select on public.plan_comments to authenticated;
grant insert (ministry_id, section, parent_id, snapshot_id, kind, discussed_on, body, author_id)
  on public.plan_comments to authenticated;
grant all on public.plan_comments to service_role;

alter table public.plan_comments enable row level security;

create policy plan_comments_mfa_gate on public.plan_comments as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy plan_comments_select on public.plan_comments
  for select to authenticated
  using ((select portal.is_leadership()) or (select portal.can_approve_plans()) or portal.is_member(ministry_id));
create policy plan_comments_insert on public.plan_comments
  for insert to authenticated
  with check (author_id = (select auth.uid())
              and (portal.can_review_plan(ministry_id) or portal.is_member(ministry_id)));
