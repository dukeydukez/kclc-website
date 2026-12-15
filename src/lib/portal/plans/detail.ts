import "server-only";

// One ministry's plan, read as the signed-in person so RLS decides: leadership,
// approvers and the ministry's own approved members see it; anyone else gets
// not_found. The viewer flags mirror the RPC checks (20261220000100,
// 20261220000200 and 20261220000300): submit_plan refuses while the plan is
// with reviewers or Final, a Final plan takes no comments, and an admin at aal2
// may save and submit any planning ministry's plan (entering it from the Word
// form). Entering is a mode the admin chooses (planPageView); their default view
// is the reader. The database checks again on every write. Fails closed:
// any read error, or content that doesn't parse, is "error".
import { unstable_rethrow } from "next/navigation";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import type { Json, MinistryRole, PlanCommentKind, PlanReviewState, PlanStatus } from "../database.aliases";
import { logPortalFailure } from "../log";
import { ReadFailed, must } from "../updates/entries";
import type { PlanContent } from "./content";
import { canApprovePlans, parsePlanContent, readPlanDates } from "./load";
import { type PlanDatesView, planDatesView } from "./view";

export const FORMER_STAFF = "Former staff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PlanCommentView = {
  id: string;
  section: number;
  parentId: string | null;
  kind: PlanCommentKind;
  discussedOn: string | null;
  body: string;
  authorId: string | null;
  authorName: string;
  createdAt: string;
  resolvedAt: string | null;
};

export type PlanSnapshotView = {
  id: string;
  number: number;
  round: PlanStatus;
  submittedAt: string;
  content: PlanContent;
  /** Submitted by someone other than the ministry's lead: an admin entering the Word form. */
  enteredForMinistry: boolean;
  /** Who submitted it, or Former staff once their profile is gone. */
  submittedByName: string;
};

export type PlanViewer = {
  id: string;
  /** An approved member of the ministry, the ministry writes a plan, and the plan isn't Final. */
  canEdit: boolean;
  /** canEdit, the ministry's lead or an admin at aal2, and the plan isn't already with reviewers. */
  canSubmit: boolean;
  /** An admin at aal2 who isn't a member: can enter the ministry's plan from its Word form (?mode=enter). */
  canEnter: boolean;
  /** canEnter, and the plan isn't already with reviewers: submit from entry mode. */
  canSubmitAsEntry: boolean;
  /** Gets the submit button rather than the lead-only hint: the lead, an admin member at aal2, or canEnter. */
  submitsPlan: boolean;
  /** An admin who could enter this plan once their session passes two-step sign-in. */
  needsSecondSignIn: boolean;
  /** Leadership or an approver, not a member of this ministry, and the plan isn't Final. */
  canReview: boolean;
  /** An approver outside the ministry, a snapshot exists, and the plan isn't Final. */
  canFinalize: boolean;
  /** An approver outside the ministry, and the plan is Final. */
  canReopen: boolean;
  leadIds: string[];
};

export type PlanDetail = {
  ministryId: string;
  name: string;
  writesPlan: boolean;
  round: PlanStatus;
  reviewState: PlanReviewState;
  revision: number;
  /** When the draft was last saved, for the editor's restore offer. */
  draftSavedAt: string | null;
  content: PlanContent;
  latestSnapshot: PlanSnapshotView | null;
  comments: PlanCommentView[];
  viewer: PlanViewer;
  dates: PlanDatesView;
};

export type PlanDetailLoad = { kind: "ok"; data: PlanDetail } | { kind: "signed_out" } | { kind: "not_found" } | { kind: "error" };

type PlanRead = { status: PlanStatus; review_state: PlanReviewState; revision: number; draft_saved_at: string | null; content: Json };
type SnapshotRead = {
  id: string;
  number: number;
  round: PlanStatus;
  submitted_at: string;
  content: Json;
  submitted_by: string | null;
  entered_for_ministry: boolean;
};
type CommentRead = {
  id: string;
  section: number;
  parent_id: string | null;
  kind: PlanCommentKind;
  discussed_on: string | null;
  body: string;
  author_id: string | null;
  created_at: string;
  resolved_at: string | null;
};

type ViewerFacts = {
  uid: string;
  reviewerRole: boolean;
  approver: boolean;
  /** An approved admin or super admin, and whether their session is at aal2. */
  admin: boolean;
  aal2: boolean;
  members: { profile_id: string; role: MinistryRole }[];
  writesPlan: boolean;
  round: PlanStatus;
  reviewState: PlanReviewState;
  hasSnapshot: boolean;
};

export function planViewer(f: ViewerFacts): PlanViewer {
  const me = f.members.find((m) => m.profile_id === f.uid);
  const member = Boolean(me);
  const final = f.round === "final";
  const open = f.writesPlan && !final;
  const adminRoute = f.admin && f.aal2;
  const canEnter = adminRoute && !member && open;
  const canEdit = member && open;
  const memberSubmits = canEdit && (me?.role === "lead" || adminRoute);
  const withReviewers = f.reviewState === "with_reviewers";
  const outsideApprover = f.approver && !member;
  return {
    id: f.uid,
    canEdit,
    canSubmit: memberSubmits && !withReviewers,
    canEnter,
    canSubmitAsEntry: canEnter && !withReviewers,
    submitsPlan: memberSubmits || canEnter,
    needsSecondSignIn: f.admin && !f.aal2 && !member && open,
    canReview: f.reviewerRole && !member && !final,
    canFinalize: outsideApprover && f.hasSnapshot && !final,
    canReopen: outsideApprover && final,
    leadIds: f.members.filter((m) => m.role === "lead").map((m) => m.profile_id),
  };
}

export type PlanPageView = "edit" | "enter" | "read";

/**
 * Which screen the plan page shows. Members who write the plan edit it, and
 * read the submitted plan with ?mode=submitted once there is one. An admin who
 * can enter it reads it like any reviewer, and gets the editor in entry mode
 * only when they ask for it with ?mode=enter; the param means nothing to
 * anyone else.
 */
export function planPageView(
  viewer: Pick<PlanViewer, "canEdit" | "canEnter">,
  mode: string | string[] | undefined,
  hasSnapshot: boolean,
): PlanPageView {
  if (viewer.canEdit) return mode === "submitted" && hasSnapshot ? "read" : "edit";
  if (viewer.canEnter && mode === "enter") return "enter";
  return "read";
}

function commentViews(rows: readonly CommentRead[], names: ReadonlyMap<string, string>): PlanCommentView[] {
  return rows.map((c) => ({
    id: c.id,
    section: c.section,
    parentId: c.parent_id,
    kind: c.kind,
    discussedOn: c.discussed_on,
    body: c.body,
    authorId: c.author_id,
    authorName: (c.author_id && names.get(c.author_id)) || FORMER_STAFF,
    createdAt: c.created_at,
    resolvedAt: c.resolved_at,
  }));
}

/** portal.session_aal2(), asked only for admins. A failed check means aal1, so the plan is read-only. */
async function adminAal2(caller: CalendarCaller): Promise<boolean> {
  if (!caller.admin) return false;
  const { data, error } = await caller.supabase.schema("portal").rpc("session_aal2");
  if (error) logPortalFailure("plan aal check", error);
  return !error && data === true;
}

export async function loadPlanDetail(ministryId: string): Promise<PlanDetailLoad> {
  if (!UUID.test(ministryId)) return { kind: "not_found" };
  try {
    const caller = await calendarCaller();
    if (!caller) return { kind: "signed_out" };
    const sb = caller.supabase;
    const [ministries, plans, snapshots, comments, members, approver, dates, aal2] = await Promise.all([
      sb.from("ministries").select("id, name, writes_plan").eq("id", ministryId).eq("archived", false).then(must<{ id: string; name: string; writes_plan: boolean }[]>),
      sb.from("ministry_plans").select("status, review_state, revision, draft_saved_at, content").eq("ministry_id", ministryId).then(must<PlanRead[]>),
      sb
        .from("plan_snapshots")
        .select("id, number, round, submitted_at, content, submitted_by, entered_for_ministry")
        .eq("ministry_id", ministryId)
        .order("number", { ascending: false })
        .limit(1)
        .then(must<SnapshotRead[]>),
      sb
        .from("plan_comments")
        .select("id, section, parent_id, kind, discussed_on, body, author_id, created_at, resolved_at")
        .eq("ministry_id", ministryId)
        .order("created_at")
        .then(must<CommentRead[]>),
      sb.from("ministry_members").select("profile_id, role").eq("ministry_id", ministryId).then(must<ViewerFacts["members"]>),
      canApprovePlans(caller),
      readPlanDates(caller),
      adminAal2(caller),
    ]);
    const ministry = (ministries ?? [])[0];
    const plan = (plans ?? [])[0];
    if (!ministry || !plan) return { kind: "not_found" };
    const snapshot = (snapshots ?? [])[0];

    const authorIds = [
      ...new Set([...(comments ?? []).map((c) => c.author_id), snapshot?.submitted_by].filter((v): v is string => Boolean(v))),
    ];
    const people: { id: string; full_name: string }[] =
      authorIds.length === 0 ? [] : (must<{ id: string; full_name: string }[]>(await sb.from("profiles").select("id, full_name").in("id", authorIds)) ?? []);

    const names = new Map(people.map((p) => [p.id, p.full_name]));

    const viewer = planViewer({
      uid: caller.uid,
      reviewerRole: caller.leadership || approver,
      approver,
      admin: caller.admin,
      aal2,
      members: members ?? [],
      writesPlan: ministry.writes_plan,
      round: plan.status,
      reviewState: plan.review_state,
      hasSnapshot: Boolean(snapshot),
    });

    return {
      kind: "ok",
      data: {
        ministryId: ministry.id,
        name: ministry.name,
        writesPlan: ministry.writes_plan,
        round: plan.status,
        reviewState: plan.review_state,
        revision: plan.revision,
        draftSavedAt: plan.draft_saved_at ?? null,
        content: parsePlanContent(plan.content),
        latestSnapshot: snapshot
          ? {
              id: snapshot.id,
              number: snapshot.number,
              round: snapshot.round,
              submittedAt: snapshot.submitted_at,
              content: parsePlanContent(snapshot.content),
              enteredForMinistry: snapshot.entered_for_ministry,
              submittedByName: (snapshot.submitted_by && names.get(snapshot.submitted_by)) || FORMER_STAFF,
            }
          : null,
        comments: commentViews(comments ?? [], names),
        viewer,
        dates: planDatesView(dates),
      },
    };
  } catch (err) {
    unstable_rethrow(err);
    logPortalFailure("plan detail load", err instanceof ReadFailed ? err.cause : err);
    return { kind: "error" };
  }
}
