// Validation for a plan update. The database guard decides who may set what
// (20261215000200_portal_plans.sql); this only checks the shape.
import { z } from "zod";
import { PLAN_STATUS_KEYS } from "./statuses";

export const planUpdateSchema = z.object({
  ministryId: z.uuid({ message: "We couldn’t find that ministry." }),
  status: z.enum(PLAN_STATUS_KEYS, { message: "Choose a status." }),
  fileId: z.uuid({ message: "Choose a file from this ministry’s folder." }).nullable(),
  // The row's updated_at when the editor loaded it (null when never changed):
  // the save only lands if nobody has changed the plan since.
  updatedAt: z.iso.datetime({ offset: true, message: "Refresh the page and try again." }).nullable(),
});

/** What the editor sends. Untrusted: updatePlan validates it with the schema above. */
export type PlanUpdateFields = { ministryId: string; status: string; fileId: string | null; updatedAt: string | null };
