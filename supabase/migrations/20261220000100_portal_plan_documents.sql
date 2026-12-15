-- KCLC staff portal: 2027 ministry plans written in the portal (part 1, data).
--
-- Access model
--   * A plan is one JSON document per ministry (ministry_plans.content). Any
--     approved member of the ministry (leads included) saves the draft through
--     portal.save_plan_draft; only the ministry's lead submits through
--     portal.submit_plan, which stores the submitted content in an immutable snapshot.
--   * Leadership, plan approvers and the ministry's approved members read the
--     plan and its snapshots. Nobody else.
--   * Final is set only by portal.finalize_plan, from the latest snapshot, by
--     someone who passes portal.can_approve_plans() and isn't a member of that
--     ministry. portal.reopen_plan (same people, with a reason) undoes it.
--   * `authenticated` no longer updates ministry_plans at all: the lead-sets-
--     Final path from 20261215000200 is gone. portal.can_set_plan_status and
--     the old guard stay so earlier migrations still apply, but nothing grants
--     a path to them.
--   * profiles.approves_plans is set only by portal.set_plan_approver (admins,
--     for leadership/admin/super_admin profiles). ministries.writes_plan is set
--     only by portal.set_ministry_writes_plan (admins). Both admin RPCs also
--     need the caller's session at aal2. Guards refuse direct
--     API writes to both columns.
--   * plan_dates is one row, read by every approved person, written only by
--     portal.set_plan_dates (leadership and admins).
--   * The lead submits the cleaned content (branch-hidden answers dropped by
--     the app) into the snapshot; the draft stays as typed. A plan already with
--     reviewers can't be submitted again until someone saves a change.
--   * Rows the old tracker moved past Not started have no snapshot, so this
--     migration resets them to Not started / Draft.
--   * Every RPC locks the plan row (select ... for update) before comparing
--     the caller's revision, so two saves can't both win.
--   * Errors: 42501 not allowed, 40001 stale revision, 55000 wrong state,
--     22001 content over 200,000 bytes, 22023 invalid argument.
--   * Audited in public.audit_log: plan.submit, plan.final, plan.reopen,
--     plan.dates, plan.approver, ministry.writes_plan. The existing
--     audit_ministry_plan trigger still adds plan.status on round changes.

-- 1. Types and columns --------------------------------------------------------
create type public.plan_review_state as enum ('draft', 'with_reviewers', 'revising');

alter table public.ministries
  add column writes_plan boolean not null default true;

update public.ministries set writes_plan = false where name in ('Pastor', 'Presbytery');

alter table public.profiles
  add column approves_plans boolean not null default false;

grant select (approves_plans) on public.profiles to authenticated;

alter table public.ministry_plans
  add column review_state public.plan_review_state not null default 'draft',
  add column content jsonb not null default '{}'::jsonb,
  add column content_version int not null default 1,
  add column revision int not null default 0,
  add column draft_saved_at timestamptz,
  add column draft_saved_by uuid references public.profiles (id) on delete set null,
  add column submitted_at timestamptz,
  add column finalized_at timestamptz,
  add column finalized_by uuid references public.profiles (id) on delete set null;

create table public.plan_snapshots (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries (id) on delete cascade,
  number int not null,
  round public.plan_status not null check (round in ('initial', 'revised')),
  content jsonb not null,
  content_version int not null,
  submitted_by uuid references public.profiles (id) on delete set null,
  submitted_at timestamptz not null default now(),
  unique (ministry_id, number)
);

create table public.plan_dates (
  id boolean primary key default true check (id),
  initial_due date,
  revised_due date,
  board_signoff date,
  updated_by uuid,
  updated_at timestamptz
);

insert into public.plan_dates (initial_due) values ('2027-01-11');

-- Rows set by the old tracker have a round but no snapshot to read, finalize or
-- reopen to. They all predate snapshots, so start them over as Not started.
update public.ministry_plans p
   set status = 'not_started', review_state = 'draft'
 where p.status <> 'not_started'
   and not exists (select 1 from public.plan_snapshots s where s.ministry_id = p.ministry_id);

-- 2. Helpers ------------------------------------------------------------------

-- Approved leadership, admin or super admin with the "Can approve plans" switch.
create function portal.can_approve_plans()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'approved'
      and p.approves_plans
      and p.church_role in ('leadership', 'admin', 'super_admin')
  )
$$;

-- Nobody reviews their own group's plan.
create function portal.can_review_plan(ministry uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (portal.is_leadership() or portal.can_approve_plans())
     and not portal.is_member(ministry)
$$;

-- 3. Guards on columns only an RPC may set -------------------------------------
-- Run as the caller so current_user tells API roles apart from the definer RPCs.
create function portal.guard_profile_approves_plans()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.approves_plans is distinct from old.approves_plans then
    raise exception 'plan approval is set through portal.set_plan_approver' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger guard_profile_approves_plans
  before update on public.profiles
  for each row execute function portal.guard_profile_approves_plans();

create function portal.guard_ministry_writes_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and ((tg_op = 'INSERT' and not new.writes_plan)
       or (tg_op = 'UPDATE' and new.writes_plan is distinct from old.writes_plan)) then
    raise exception 'writes a plan is set through portal.set_ministry_writes_plan' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger guard_ministry_writes_plan
  before insert or update on public.ministries
  for each row execute function portal.guard_ministry_writes_plan();

-- 4. RPCs ---------------------------------------------------------------------

-- Any approved member saves the draft. Returns the new revision.
create function portal.save_plan_draft(p_ministry uuid, p_content jsonb, p_revision int)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  plan public.ministry_plans;
  writes boolean;
begin
  if not (portal.is_member(p_ministry) and portal.mfa_satisfied()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object' or p_revision is null then
    raise exception 'invalid argument' using errcode = '22023';
  end if;
  if octet_length(p_content::text) > 200000 then
    raise exception 'plan is too large' using errcode = '22001';
  end if;

  select * into plan from public.ministry_plans where ministry_id = p_ministry for update;
  select m.writes_plan into writes from public.ministries m where m.id = p_ministry;
  if not found or plan.ministry_id is null then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if not writes then
    raise exception 'ministry does not write a plan' using errcode = '55000';
  end if;
  if plan.status = 'final' then
    raise exception 'plan is final' using errcode = '55000';
  end if;
  if plan.revision <> p_revision then
    raise exception 'plan changed elsewhere' using errcode = '40001';
  end if;

  update public.ministry_plans
     set content = p_content,
         revision = plan.revision + 1,
         draft_saved_at = now(),
         draft_saved_by = (select auth.uid()),
         review_state = case when plan.review_state = 'with_reviewers'
                             then 'revising'::public.plan_review_state
                             else plan.review_state end
   where ministry_id = p_ministry;

  return plan.revision + 1;
end
$$;

-- The lead submits the plan at p_revision. p_content is what the snapshot
-- keeps: the draft with branch-hidden answers removed by the app. The draft
-- itself is left as it is. Returns the new snapshot's id.
create function portal.submit_plan(p_ministry uuid, p_revision int, p_content jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  plan public.ministry_plans;
  writes boolean;
  next_number int;
  next_round public.plan_status;
  snapshot uuid;
begin
  if not (portal.is_lead(p_ministry) and portal.mfa_satisfied()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if p_revision is null or p_content is null or jsonb_typeof(p_content) <> 'object' then
    raise exception 'invalid argument' using errcode = '22023';
  end if;
  if octet_length(p_content::text) > 200000 then
    raise exception 'plan is too large' using errcode = '22001';
  end if;

  select * into plan from public.ministry_plans where ministry_id = p_ministry for update;
  select m.writes_plan into writes from public.ministries m where m.id = p_ministry;
  if not found or plan.ministry_id is null then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if not writes then
    raise exception 'ministry does not write a plan' using errcode = '55000';
  end if;
  if plan.status = 'final' then
    raise exception 'plan is final' using errcode = '55000';
  end if;
  if plan.revision <> p_revision then
    raise exception 'plan changed elsewhere' using errcode = '40001';
  end if;
  if plan.review_state = 'with_reviewers' then
    raise exception 'plan is not changed' using errcode = '55000';
  end if;

  select coalesce(max(s.number), 0) + 1 into next_number
    from public.plan_snapshots s where s.ministry_id = p_ministry;
  next_round := case when next_number = 1 then 'initial' else 'revised' end;

  insert into public.plan_snapshots (ministry_id, number, round, content, content_version, submitted_by)
  values (p_ministry, next_number, next_round, p_content, plan.content_version, (select auth.uid()))
  returning id into snapshot;

  update public.ministry_plans
     set status = next_round,
         review_state = 'with_reviewers',
         submitted_at = now()
   where ministry_id = p_ministry;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'plan.submit', 'ministry', p_ministry,
          jsonb_build_object('snapshot', snapshot, 'number', next_number, 'round', next_round));

  return snapshot;
end
$$;

-- An approver outside the ministry marks the latest snapshot Final.
create function portal.finalize_plan(p_ministry uuid, p_snapshot uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  plan public.ministry_plans;
  latest public.plan_snapshots;
begin
  if not (portal.can_approve_plans() and not portal.is_member(p_ministry) and portal.mfa_satisfied()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;

  select * into plan from public.ministry_plans where ministry_id = p_ministry for update;
  if not found then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if plan.status = 'final' then
    raise exception 'plan is final' using errcode = '55000';
  end if;

  select * into latest from public.plan_snapshots s
   where s.ministry_id = p_ministry order by s.number desc limit 1;
  if latest.id is null then
    raise exception 'plan is not submitted' using errcode = '55000';
  end if;
  if p_snapshot is distinct from latest.id then
    raise exception 'snapshot is not the latest' using errcode = '55000';
  end if;

  update public.ministry_plans
     set status = 'final',
         finalized_at = now(),
         finalized_by = (select auth.uid())
   where ministry_id = p_ministry;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'plan.final', 'ministry', p_ministry,
          jsonb_build_object('snapshot', latest.id, 'number', latest.number));
end
$$;

-- An approver outside the ministry reopens a Final plan, with a reason.
create function portal.reopen_plan(p_ministry uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  plan public.ministry_plans;
  reason text := btrim(p_reason);
  back_to public.plan_status;
begin
  if not (portal.can_approve_plans() and not portal.is_member(p_ministry) and portal.mfa_satisfied()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if reason is null or char_length(reason) not between 1 and 500 then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  select * into plan from public.ministry_plans where ministry_id = p_ministry for update;
  if not found then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if plan.status <> 'final' then
    raise exception 'plan is not final' using errcode = '55000';
  end if;

  select s.round into back_to from public.plan_snapshots s
   where s.ministry_id = p_ministry order by s.number desc limit 1;
  back_to := coalesce(back_to, 'not_started');

  update public.ministry_plans
     set status = back_to,
         review_state = 'revising',
         finalized_at = null,
         finalized_by = null
   where ministry_id = p_ministry;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'plan.reopen', 'ministry', p_ministry,
          jsonb_build_object('reason', reason, 'to', back_to));
end
$$;

-- Leadership and admins set the three plan dates. Null clears a date.
create function portal.set_plan_dates(p_initial date, p_revised date, p_board date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  before_row public.plan_dates;
begin
  if not (portal.is_leadership() and portal.mfa_satisfied()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;

  select * into before_row from public.plan_dates where id for update;

  update public.plan_dates
     set initial_due = p_initial,
         revised_due = p_revised,
         board_signoff = p_board,
         updated_by = (select auth.uid()),
         updated_at = now()
   where id;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'plan.dates', 'plan_dates', null,
          jsonb_build_object(
            'from', jsonb_build_object('initial_due', before_row.initial_due,
                                       'revised_due', before_row.revised_due,
                                       'board_signoff', before_row.board_signoff),
            'to', jsonb_build_object('initial_due', p_initial,
                                     'revised_due', p_revised,
                                     'board_signoff', p_board)));
end
$$;

-- Admins turn "Can approve plans" on or off. On only for approved leadership,
-- admin or super admin profiles (they carry two-factor).
create function portal.set_plan_approver(p_profile uuid, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  target public.profiles;
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  select * into target from public.profiles where id = p_profile for update;
  if not found
     or (p_on and not (target.status = 'approved'
                       and target.church_role in ('leadership', 'admin', 'super_admin'))) then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  update public.profiles set approves_plans = p_on where id = p_profile;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'plan.approver', 'profile', p_profile, jsonb_build_object('on', p_on));
end
$$;

-- Admins choose which groups write a plan.
create function portal.set_ministry_writes_plan(p_ministry uuid, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  update public.ministries set writes_plan = p_on where id = p_ministry;
  if not found then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'ministry.writes_plan', 'ministry', p_ministry, jsonb_build_object('on', p_on));
end
$$;

-- 5. Function privileges --------------------------------------------------------
revoke all on function
  portal.can_approve_plans(),
  portal.can_review_plan(uuid),
  portal.guard_profile_approves_plans(),
  portal.guard_ministry_writes_plan(),
  portal.save_plan_draft(uuid, jsonb, int),
  portal.submit_plan(uuid, int, jsonb),
  portal.finalize_plan(uuid, uuid),
  portal.reopen_plan(uuid, text),
  portal.set_plan_dates(date, date, date),
  portal.set_plan_approver(uuid, boolean),
  portal.set_ministry_writes_plan(uuid, boolean)
from public, anon, authenticated;

grant execute on function
  portal.can_approve_plans(),
  portal.can_review_plan(uuid),
  portal.save_plan_draft(uuid, jsonb, int),
  portal.submit_plan(uuid, int, jsonb),
  portal.finalize_plan(uuid, uuid),
  portal.reopen_plan(uuid, text),
  portal.set_plan_dates(date, date, date),
  portal.set_plan_approver(uuid, boolean),
  portal.set_ministry_writes_plan(uuid, boolean)
to authenticated, service_role;

-- No API path to the old lead-sets-status rule.
revoke execute on function portal.can_set_plan_status(uuid, public.plan_status) from authenticated;

-- 6. Table privileges and row level security -----------------------------------
revoke update on public.ministry_plans from authenticated;
drop policy ministry_plans_update on public.ministry_plans;
drop policy ministry_plans_select on public.ministry_plans;
create policy ministry_plans_select on public.ministry_plans
  for select to authenticated
  using ((select portal.is_leadership()) or (select portal.can_approve_plans()) or portal.is_member(ministry_id));

revoke all on public.plan_snapshots, public.plan_dates from public, anon, authenticated;
grant select on public.plan_snapshots, public.plan_dates to authenticated;
grant all on public.plan_snapshots, public.plan_dates to service_role;

alter table public.plan_snapshots enable row level security;
alter table public.plan_dates enable row level security;

create policy plan_snapshots_mfa_gate on public.plan_snapshots as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy plan_snapshots_select on public.plan_snapshots
  for select to authenticated
  using ((select portal.is_leadership()) or (select portal.can_approve_plans()) or portal.is_member(ministry_id));

create policy plan_dates_mfa_gate on public.plan_dates as restrictive
  for all to authenticated
  using ((select portal.mfa_satisfied())) with check ((select portal.mfa_satisfied()));
create policy plan_dates_select on public.plan_dates
  for select to authenticated
  using ((select portal.is_approved()));
