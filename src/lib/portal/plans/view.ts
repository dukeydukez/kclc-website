// Pure shaping for the 2027 plan board and the plan dates, shared by the
// loaders (load.ts, detail.ts), the screens and the preview. Who may see a row
// is decided by RLS and the loader; this only shapes what came back.
import { torontoDateString, torontoMidnight } from "../calendar/zone";
import type { PlanCommentKind, PlanReviewState, PlanStatus } from "../database.aliases";
import { formatDay } from "../files/view";
import { type PlanContent, budgetTotalCents } from "./content";
import { planReviewStateLabel, planStatusLabel } from "./statuses";

export const DATES_TO_COME = "Dates to come from Operations";

export type PlanDatesRow = { initial_due: string | null; revised_due: string | null; board_signoff: string | null };
export type PlanDatesView = { set: boolean; lines: string[] };

export type PlanBoardRow = {
  ministryId: string;
  name: string;
  round: PlanStatus;
  reviewState: PlanReviewState;
  /** "Initial · With reviewers", or "Final" once locked. */
  label: string;
  lastSubmittedAt: string | null;
  openComments: number;
  /** The latest snapshot's budget total; null before the first submit. */
  budgetCents: number | null;
  /** Initial is due and passed, and the plan is still Not started. */
  late: boolean;
};

export type PlanBoard = { dates: PlanDatesView; rows: PlanBoardRow[]; canSetDates: boolean };

export type CommentCountRow = { parent_id: string | null; kind: PlanCommentKind; resolved_at: string | null };

export type PlanBoardRaw = {
  /** The planning ministries this board shows. */
  ministries: { id: string; name: string; sort_order: number }[];
  plans: { ministry_id: string; status: PlanStatus; review_state: PlanReviewState; submitted_at: string | null }[];
  /** The latest snapshot of each ministry that has one, already parsed. */
  latest: { ministry_id: string; content: PlanContent }[];
  comments: (CommentCountRow & { ministry_id: string })[];
  dates: PlanDatesRow | null;
  canSetDates: boolean;
};

/** "Month D, YYYY" for a YYYY-MM-DD date, read in Toronto. */
const formatDate = (date: string) => formatDay(torontoMidnight(date).toISOString());

/** The date lines in order, or the single "Dates to come" line while none is set. */
export function planDatesView(row: PlanDatesRow | null): PlanDatesView {
  const lines = [
    row?.initial_due ? `Initial plans due ${formatDate(row.initial_due)}` : null,
    row?.revised_due ? `Revised plans due ${formatDate(row.revised_due)}` : null,
    row?.board_signoff ? `Board sign-off ${formatDate(row.board_signoff)}` : null,
  ].filter((l): l is string => l !== null);
  return lines.length > 0 ? { set: true, lines } : { set: false, lines: [DATES_TO_COME] };
}

/** Round and review state in words. A Final plan reads just "Final". */
export function planLabel(round: PlanStatus, state: PlanReviewState): string {
  return round === "final" ? planStatusLabel(round) : `${planStatusLabel(round)} · ${planReviewStateLabel(state)}`;
}

/** Late once Toronto's date is past the Initial due date while the plan is Not started. */
export function isLate(round: PlanStatus, initialDue: string | null, now: Date): boolean {
  return round === "not_started" && initialDue !== null && torontoDateString(now) > initialDue;
}

/** Unresolved top-level comments. Replies and offline notes aren't counted. */
export function openCommentCount(comments: readonly CommentCountRow[]): number {
  return comments.filter((c) => c.parent_id === null && c.kind === "comment" && c.resolved_at === null).length;
}

/** "1 open comment", "3 open comments". */
export function openCommentsLabel(n: number): string {
  return `${n} open comment${n === 1 ? "" : "s"}`;
}

export function buildPlanBoard(raw: PlanBoardRaw, now: Date): PlanBoard {
  const plans = new Map(raw.plans.map((p) => [p.ministry_id, p]));
  const latest = new Map(raw.latest.map((s) => [s.ministry_id, s.content]));
  const initialDue = raw.dates?.initial_due ?? null;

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
          label: planLabel(plan.status, plan.review_state),
          lastSubmittedAt: plan.submitted_at,
          openComments: openCommentCount(raw.comments.filter((c) => c.ministry_id === m.id)),
          budgetCents: snapshot ? budgetTotalCents(snapshot) : null,
          late: isLate(plan.status, initialDue, now),
        },
      ];
    });

  return { dates: planDatesView(raw.dates), rows, canSetDates: raw.canSetDates };
}
