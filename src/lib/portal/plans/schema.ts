// Validation for the plan actions. The RPCs and the comment guard decide who
// may do what (20261220000100 and 20261220000200); this only checks the shape,
// and matches the database limits so a refusal comes back as plain copy.
import { z } from "zod";
import { isoDay } from "../admin/schema";
import { planContentSchema } from "./content";

const ministryId = z.uuid({ message: "We couldn’t find that ministry." });
const revision = z.number({ message: "Reload the page and try again." }).int().min(0, "Reload the page and try again.");
const day = isoDay.nullable();

export const saveDraftSchema = z.object({ ministryId, revision, content: planContentSchema });

export const submitSchema = z.object({ ministryId, revision });

export const finalizeSchema = z.object({ ministryId, snapshotId: z.uuid({ message: "Reload the page and try again." }) });

export const reopenSchema = z.object({
  ministryId,
  reason: z.string().trim().min(1, "Say why it’s being reopened.").max(500, "Keep the reason to 500 characters or fewer."),
});

export const commentSchema = z.object({
  ministryId,
  section: z.number().int().min(0).max(10),
  parentId: z.uuid().nullable(),
  snapshotId: z.uuid().nullable(),
  body: z.string().trim().min(1, "Write your comment first.").max(4000, "Keep comments to 4,000 characters or fewer."),
  offline: z.object({ discussedOn: isoDay }).optional(),
});

export const resolveCommentSchema = z.object({ commentId: z.uuid({ message: "Reload the page and try again." }), resolved: z.boolean() });

export const planDatesSchema = z.object({ initialDue: day, revisedDue: day, boardSignoff: day });
