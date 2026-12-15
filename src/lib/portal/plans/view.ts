// Pure shaping for the 2027 plan board and the plan dates, shared by the
// loaders (load.ts, detail.ts), the screens and the preview. Who may see a row
// is decided by RLS and the loader; this only shapes what came back.
import { torontoDateString, torontoMidnight } from "../calendar/zone";
import type { PlanCommentKind, PlanReviewState, PlanStatus } from "../database.aliases";
import { formatDay } from "../files/view";
import { type PlanContent, budgetTotalCents } from "./content";
import { PLAN_SECTIONS } from "./questions";
import { sectionStatus } from "./readiness";
import { planStatusLabel } from "./statuses";

export const planPath = (ministryId: string) => `/portal/plans/${ministryId}`;

export const DATES_TO_COME = "Dates to come from Operations";

export type PlanDatesRow = { initial_due: string | null; revised_due: string | null; board_signoff: string | null };
export type PlanDatesView = { set: boolean; lines: string[] };

export type PlanBoardRow = {
  ministryId: string;
  name: string;
  round: PlanStatus;
  reviewState: PlanReviewState;
  /** One plain phrase, from planLabel: "Initial plan with reviewers", or "Final" once locked. */
  label: string;
  lastSubmittedAt: string | null;
  openComments: number;
  /** The latest snapshot's budget total; null before the first submit. */
  budgetCents: number | null;
  /** Initial is due and passed, and the plan is still Not started. */
  late: boolean;
  /** Sections done in the working draft, out of all ten; null once Final. */
  /** Sections done; a Final plan counts as complete. */
  progress: { done: number; total: number; sections: readonly boolean[] };
  /** When the draft was last saved; null if nobody has saved it. */
  draftSavedAt: string | null;
  /** The viewer may enter this plan from its Word form (canEnterPlan). */
  canEnter: boolean;
};

export type PlanBoard = { dates: PlanDatesView; rows: PlanBoardRow[] };

export type CommentCountRow = { parent_id: string | null; kind: PlanCommentKind; resolved_at: string | null };

export type PlanBoardRaw = {
  /** The planning ministries this board shows. */
  ministries: { id: string; name: string; sort_order: number }[];
  plans: {
    ministry_id: string;
    status: PlanStatus;
    review_state: PlanReviewState;
    submitted_at: string | null;
    draft_saved_at?: string | null;
    /** The working draft, already parsed. Used for section counts only; never sent to the page. */
    content?: PlanContent;
  }[];
  /** The latest snapshot of each ministry that has one, already parsed. */
  latest: { ministry_id: string; content: PlanContent }[];
  comments: (CommentCountRow & { ministry_id: string })[];
  dates: PlanDatesRow | null;
  /** An approved admin whose session is at aal2. Missing means no. */
  entryRoute?: boolean;
  /** The ministries the viewer belongs to; an admin never enters their own group's plan. */
  memberOf?: readonly string[];
};

/**
 * An admin at aal2 may enter a plan from its Word form for a planning ministry
 * they don't belong to, until it's Final. Shared by the board and the plan page.
 */
export function canEnterPlan(f: { adminAal2: boolean; member: boolean; writesPlan: boolean; round: PlanStatus }): boolean {
  return f.adminAal2 && !f.member && f.writesPlan && f.round !== "final";
}

/** "Month D, YYYY" for a YYYY-MM-DD date, read in Toronto. */
const formatDate = (date: string) => formatDay(torontoMidnight(date).toISOString());

/** The date lines in order, or the single "Dates to come" line while none is set. */
export function planDatesView(row: PlanDatesRow | null): PlanDatesView {
  const lines = datedLines(row).map((d) => d.line);
  return lines.length > 0 ? { set: true, lines } : { set: false, lines: [DATES_TO_COME] };
}

/** The set dates with their lines, in order. */
function datedLines(row: PlanDatesRow | null): { date: string; line: string }[] {
  return [
    row?.initial_due ? { date: row.initial_due, line: `Initial plans due ${formatDate(row.initial_due)}` } : null,
    row?.revised_due ? { date: row.revised_due, line: `Revised plans due ${formatDate(row.revised_due)}` } : null,
    row?.board_signoff ? { date: row.board_signoff, line: `Board sign-off ${formatDate(row.board_signoff)}` } : null,
  ].filter((d): d is { date: string; line: string } => d !== null);
}

/**
 * The next plan date on or after `now`'s Toronto date, as its line. Once every
 * set date has passed, the last one; with none set, "Dates to come from Operations".
 */
export function nextPlanDateLine(row: PlanDatesRow | null, now: Date): string {
  const dated = datedLines(row);
  if (dated.length === 0) return DATES_TO_COME;
  const today = torontoDateString(now);
  return (dated.find((d) => d.date >= today) ?? dated[dated.length - 1]).line;
}

/** A saved draft before the first submit. Pills show it in pale gold so it reads apart from Not started. */
/** Done/total and which sections, from one done flag per section. */
function progressOf(sections: boolean[]): PlanBoardRow["progress"] {
  return { done: sections.filter(Boolean).length, total: sections.length, sections };
}

export const DRAFT_LABEL = "Draft in progress";

/**
 * Round and review state as one plain phrase: "Not started", "Initial plan with
 * reviewers", "Revising initial plan", "Revised plan with reviewers", "Reworking
 * revised plan", "Final". A plan that isn't with reviewers is back with the lead.
 * Before the first submit, a saved draft reads "Draft in progress".
 */
export function planLabel(round: PlanStatus, state: PlanReviewState, draftSaved = false): string {
  if (round === "not_started") return draftSaved ? DRAFT_LABEL : planStatusLabel(round);
  if (round === "final") return planStatusLabel(round);
  const name = planStatusLabel(round).toLowerCase();
  if (state === "with_reviewers") return `${planStatusLabel(round)} plan with reviewers`;
  return round === "revised" ? `Reworking ${name} plan` : `Revising ${name} plan`;
}

/** Late once Toronto's date is past the Initial due date while the plan is Not started. */
export function isLate(round: PlanStatus, initialDue: string | null, now: Date): boolean {
  return round === "not_started" && initialDue !== null && torontoDateString(now) > initialDue;
}

/** Unresolved top-level comments. Replies and offline notes aren't counted. */
export function openCommentCount(comments: readonly CommentCountRow[]): number {
  return comments.filter((c) => c.parent_id === null && c.kind === "comment" && c.resolved_at === null).length;
}

/** "No open comments", "1 open comment", "3 open comments". */
export function openCommentsLabel(n: number): string {
  if (n === 0) return "No open comments";
  return `${n} open comment${n === 1 ? "" : "s"}`;
}

export function buildPlanBoard(raw: PlanBoardRaw, now: Date): PlanBoard {
  const plans = new Map(raw.plans.map((p) => [p.ministry_id, p]));
  const latest = new Map(raw.latest.map((s) => [s.ministry_id, s.content]));
  const initialDue = raw.dates?.initial_due ?? null;
  const memberOf = new Set(raw.memberOf ?? []);

  const rows = [...raw.ministries]
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .flatMap((m): PlanBoardRow[] => {
      const plan = plans.get(m.id);
      if (!plan) return [];
      const snapshot = latest.get(m.id);
      return [
        {
          ministryId: m.id,
          name: m.name,
          round: plan.status,
          reviewState: plan.review_state,
          label: planLabel(plan.status, plan.review_state, Boolean(plan.draft_saved_at)),
          lastSubmittedAt: plan.submitted_at,
          openComments: openCommentCount(raw.comments.filter((c) => c.ministry_id === m.id)),
          budgetCents: snapshot ? budgetTotalCents(snapshot) : null,
          late: isLate(plan.status, initialDue, now),
          progress: progressOf(plan.status === "final" ? PLAN_SECTIONS.map(() => true) : sectionStatus(plan.content ?? {})),
          draftSavedAt: plan.draft_saved_at ?? null,
          canEnter: canEnterPlan({ adminAal2: raw.entryRoute === true, member: memberOf.has(m.id), writesPlan: true, round: plan.status }),
        },
      ];
    });

  return { dates: planDatesView(raw.dates), rows };
}
