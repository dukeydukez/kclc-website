// Validation for the plan actions. The RPCs and the comment guard decide who
// may do what (20261220000100 and 20261220000200); this only checks the shape,
// and matches the database limits so a refusal comes back as plain copy.
// Only the messages listed in OWN_COPY reach the page; anything else zod says
// (a bad answer inside the plan content, say) becomes the generic line.
import { z } from "zod";
import { isoDay } from "../admin/schema";
import { GENERIC } from "../calendar/errors";
import { planContentSchema } from "./content";

const RELOAD = "Reload the page and try again.";
const NO_MINISTRY = "We couldn’t find that ministry.";
const NO_REASON = "Say why it’s being reopened.";
const LONG_REASON = "Keep the reason to 500 characters or fewer.";
const NO_BODY = "Write your comment first.";
const LONG_BODY = "Keep comments to 4,000 characters or fewer.";
// isoDay's own copy (admin/schema.ts). If that wording changes, it falls back to GENERIC.
const DATE_SHAPE = "Use a date like 2027-01-31.";
const REAL_DATE = "Use a real date.";

const OWN_COPY: ReadonlySet<string> = new Set([RELOAD, NO_MINISTRY, NO_REASON, LONG_REASON, NO_BODY, LONG_BODY, DATE_SHAPE, REAL_DATE]);

/** The first issue's message when it's ours, otherwise the generic line: zod's own English never reaches the page. */
export function planInputError(error: z.ZodError): string {
  const message = error.issues[0]?.message ?? "";
  return OWN_COPY.has(message) ? message : GENERIC;
}

const ministryId = z.uuid({ message: NO_MINISTRY });
const revision = z.number({ message: RELOAD }).int({ message: RELOAD }).min(0, RELOAD);
const id = z.uuid({ message: RELOAD });
const day = isoDay.nullable();

export const saveDraftSchema = z.object({ ministryId, revision, content: planContentSchema });

export const submitSchema = z.object({ ministryId, revision });

export const finalizeSchema = z.object({ ministryId, snapshotId: id });

export const reopenSchema = z.object({
  ministryId,
  reason: z.string({ message: NO_REASON }).trim().min(1, NO_REASON).max(500, LONG_REASON),
});

export const commentSchema = z.object({
  ministryId,
  section: z.number({ message: RELOAD }).int({ message: RELOAD }).min(0, RELOAD).max(10, RELOAD),
  parentId: id.nullable(),
  snapshotId: id.nullable(),
  body: z.string({ message: NO_BODY }).trim().min(1, NO_BODY).max(4000, LONG_BODY),
  offline: z.object({ discussedOn: isoDay }).optional(),
});

export const resolveCommentSchema = z.object({ commentId: id, resolved: z.boolean({ message: RELOAD }) });

export const planDatesSchema = z.object({ initialDue: day, revisedDue: day, boardSignoff: day });
