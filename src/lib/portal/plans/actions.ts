"use server";

// Plan tracker writes, made as the signed-in person so the ministry_plans RLS
// and guard decide (20261215000200_portal_plans.sql). The admin client is never
// used here. The guard stamps updated_by and updated_at and audits the change.
import { revalidatePath } from "next/cache";
import type { ActionResult } from "../auth/schema";
import { GENERIC } from "../calendar/errors";
import { calendarCaller } from "../calendar/session";
import { logPortalFailure } from "../log";
import { LEAD_ONLY, mapPlanError } from "./errors";
import { type PlanUpdateFields, planUpdateSchema } from "./schema";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const BOARD = "/portal/plans";

/** Sets a ministry's plan status and file. Leads on their own ministries; leadership on any. */
export async function updatePlan(input: PlanUpdateFields): Promise<ActionResult> {
  const parsed = planUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC };
  const { ministryId, status, fileId } = parsed.data;
  try {
    const caller = await calendarCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await caller.supabase
      .from("ministry_plans")
      .update({ status, file_id: fileId })
      .eq("ministry_id", ministryId)
      .select("ministry_id");
    if (error) {
      logPortalFailure("plan update", error);
      return { ok: false, error: mapPlanError(error) };
    }
    // No row back means RLS hid the row from this caller.
    if ((data ?? []).length === 0) return { ok: false, error: LEAD_ONLY };
  } catch (err) {
    logPortalFailure("plan update", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(BOARD);
  return { ok: true, message: "Plan saved." };
}
