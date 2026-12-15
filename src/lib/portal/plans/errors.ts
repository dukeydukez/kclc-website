// Refusals from the plan RPCs and the comment guard (20261220000100 and
// 20261220000200), turned into copy. Database text never reaches the page:
// 55000 is matched by its exact message, and any 55000 not listed here is generic.
import { GENERIC } from "../calendar/errors";

export const CONFLICT = "Someone else changed this plan since you opened it. Your text is kept on this device. Reload to see their changes.";
export const NOT_YOURS = "You can’t change this plan.";
export const LOCKED = "This plan is Final. Ask the pastor if it needs to change.";
const ALREADY_SUBMITTED = "You’ve already submitted this version. Make a change, then submit again.";
const NOT_FINAL = "This plan isn’t Final.";
const TOO_LARGE = "This plan is too long to save. Shorten the longest answers and try again.";

const STATE_COPY: Readonly<Record<string, string>> = {
  "plan is final": LOCKED,
  "plan is not changed": ALREADY_SUBMITTED,
  "plan is not final": NOT_FINAL,
};

export function mapPlanError(err: unknown): string {
  const e = err && typeof err === "object" ? (err as { code?: unknown; message?: unknown }) : {};
  const code = typeof e.code === "string" ? e.code : "";
  const message = typeof e.message === "string" ? e.message : "";
  if (code === "40001") return CONFLICT;
  if (code === "42501") return NOT_YOURS;
  if (code === "22001") return TOO_LARGE;
  if (code === "55000") return STATE_COPY[message] ?? GENERIC;
  return GENERIC;
}
