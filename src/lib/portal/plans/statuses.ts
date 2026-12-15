// The four plan rounds and three review states, in board order. Labels are always shown in words:
// a status is never told by colour alone.
import type { PlanReviewState, PlanStatus } from "../database.aliases";

export type PlanStatusLabel = "Not started" | "Initial" | "Revised" | "Final";

export const PLAN_STATUSES: readonly { key: PlanStatus; label: PlanStatusLabel }[] = [
  { key: "not_started", label: "Not started" },
  { key: "initial", label: "Initial" },
  { key: "revised", label: "Revised" },
  { key: "final", label: "Final" },
];

/** The enum values in order, for zod and the summary. */
export const PLAN_STATUS_KEYS = ["not_started", "initial", "revised", "final"] as const satisfies readonly PlanStatus[];

export function planStatusLabel(status: PlanStatus): PlanStatusLabel {
  return PLAN_STATUSES.find((s) => s.key === status)?.label ?? "Not started";
}

export type PlanReviewStateLabel = "Draft" | "With reviewers" | "Revising";

export const PLAN_REVIEW_STATES: readonly { key: PlanReviewState; label: PlanReviewStateLabel }[] = [
  { key: "draft", label: "Draft" },
  { key: "with_reviewers", label: "With reviewers" },
  { key: "revising", label: "Revising" },
];

export function planReviewStateLabel(state: PlanReviewState): PlanReviewStateLabel {
  return PLAN_REVIEW_STATES.find((s) => s.key === state)?.label ?? "Draft";
}
