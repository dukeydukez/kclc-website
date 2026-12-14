// Database refusals from plan writes, turned into messages. Database text never
// reaches the page. Checked in order: the folder check and the guard's
// read-only refusal are matched by their exact text (20261215000200_portal_plans.sql)
// before the generic 42501, because the read-only refusal shares that code.
import { GENERIC } from "../calendar/errors";

export const LEAD_ONLY = "Only this ministry’s lead or leadership can update this plan.";
export const CHANGED_ELSEWHERE = "Someone else just changed this plan. Refresh to see it.";
export const WRONG_FOLDER = "Choose a file from this ministry’s folder.";

export function mapPlanError(err: unknown): string {
  const e = err && typeof err === "object" ? (err as { code?: unknown; message?: unknown }) : {};
  const code = typeof e.code === "string" ? e.code : "";
  const message = typeof e.message === "string" ? e.message : "";
  if (code === "23514" && message === "plan file must be in this ministry’s folder") return WRONG_FOLDER;
  if (message === "plan ministry and created date are read-only") return GENERIC;
  if (code === "42501") return LEAD_ONLY;
  if (message === "you cannot set this plan status") return LEAD_ONLY;
  return GENERIC;
}
