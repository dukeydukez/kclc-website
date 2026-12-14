// Validation for a plan update. The database guard decides who may set what
// (20261215000200_portal_plans.sql); this only checks the shape.
import { z } from "zod";
import { PLAN_STATUS_KEYS } from "./statuses";

export const planUpdateSchema = z.object({
  ministryId: z.uuid({ message: "We couldn’t find that ministry." }),
  status: z.enum(PLAN_STATUS_KEYS, { message: "Choose a status." }),
  fileId: z.uuid({ message: "Choose a file from this ministry’s folder." }).nullable(),
});

/** What the editor sends. Untrusted: updatePlan validates it with the schema above. */
export type PlanUpdateFields = { ministryId: string; status: string; fileId: string | null };
