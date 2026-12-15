-- KCLC staff portal: admins enter a ministry's 2027 plan from its Word form
-- (spec section 16, decided by Dwayne on December 14, 2026).
--
-- Access model
--   * Ministries fill in Patrick's Word form and email it in; an admin types it
--     into the portal. portal.save_plan_draft and portal.submit_plan also admit
--     portal.can_administer() with the session at aal2 (portal.session_aal2()),
--     for any ministry, member or not. Members and leads keep their own routes.
--   * plan_snapshots.entered_for_ministry is true when the submitter isn't that
--     ministry's lead, so the reader can say "Entered by {name} from the Word
--     form". submitted_by already records who.
--   * Everything else in both RPCs is unchanged from 20261220000100: writes_plan
--     (55000), the Final lock (55000), the revision check (40001), the size cap
--     (22001), argument checks (22023), the with-reviewers refusal and the
--     plan.submit audit row. Review, comments and Final are untouched.

-- 1. Column ----------------------------------------------------------------------
alter table public.plan_snapshots
  add column entered_for_ministry boolean not null default false;

-- 2. RPCs ------------------------------------------------------------------------

-- Any approved member, or an admin at aal2, saves the draft. Returns the new revision.
create or replace function portal.save_plan_draft(p_ministry uuid, p_content jsonb, p_revision int)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  plan public.ministry_plans;
  writes boolean;
begin
  if not ((portal.is_member(p_ministry) and portal.mfa_satisfied())
          or (portal.can_administer() and portal.session_aal2())) then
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

-- The lead, or an admin at aal2, submits the plan at p_revision. p_content is what the snapshot
-- keeps: the draft with branch-hidden answers removed by the app. The draft
-- itself is left as it is. Returns the new snapshot's id.
create or replace function portal.submit_plan(p_ministry uuid, p_revision int, p_content jsonb)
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
  if not ((portal.is_lead(p_ministry) and portal.mfa_satisfied())
          or (portal.can_administer() and portal.session_aal2())) then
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

  insert into public.plan_snapshots (ministry_id, number, round, content, content_version, submitted_by,
                                     entered_for_ministry)
  values (p_ministry, next_number, next_round, p_content, plan.content_version, (select auth.uid()),
          not portal.is_lead(p_ministry))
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

-- 3. Function privileges -----------------------------------------------------------
revoke all on function
  portal.save_plan_draft(uuid, jsonb, int),
  portal.submit_plan(uuid, int, jsonb)
from public, anon, authenticated;

grant execute on function
  portal.save_plan_draft(uuid, jsonb, int),
  portal.submit_plan(uuid, int, jsonb)
to authenticated, service_role;
