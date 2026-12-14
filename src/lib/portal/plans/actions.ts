"use server";

// Plan tracker writes, made as the signed-in person so the ministry_plans RLS
// and guard decide (20261215000200_portal_plans.sql). The admin client is never
// used here. The guard stamps updated_by and updated_at and audits the change.
import { revalidatePath } from "next/cache";
import type { ActionResult } from "../auth/schema";
import { GENERIC } from "../calendar/errors";
import { calendarCaller } from "../calendar/session";
import { logPortalFailure } from "../log";
import { CHANGED_ELSEWHERE, LEAD_ONLY, mapPlanError } from "./errors";
import { type PlanUpdateFields, planUpdateSchema } from "./schema";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const BOARD = "/portal/plans";

/** Two timestamps (or two nulls) naming the same moment, whatever their text. */
function sameInstant(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return Date.parse(a) === Date.parse(b);
}

/**
 * Sets a ministry's plan status and file. Leads on their own ministries;
 * leadership on any. Optimistic: the update only matches the row as the editor
 * loaded it, so two people saving at once can't quietly undo each other.
 */
export async function updatePlan(input: PlanUpdateFields): Promise<ActionResult> {
  const parsed = planUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC };
  const { ministryId, status, fileId, updatedAt } = parsed.data;
  try {
    const caller = await calendarCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const update = caller.supabase.from("ministry_plans").update({ status, file_id: fileId }).eq("ministry_id", ministryId);
    const { data, error } = await (updatedAt === null ? update.is("updated_at", null) : update.eq("updated_at", updatedAt)).select(
      "ministry_id",
    );
    if (error) {
      logPortalFailure("plan update", error);
      return { ok: false, error: mapPlanError(error) };
    }
    if ((data ?? []).length === 0) {
      // No row back: either the plan changed since the editor loaded it, or
      // RLS hid the row from this caller. The board shows every plan, so a
      // readable row with a different updated_at means someone else saved.
      const now = await caller.supabase.from("ministry_plans").select("updated_at").eq("ministry_id", ministryId);
      if (now.error) {
        logPortalFailure("plan reread", now.error);
        return { ok: false, error: GENERIC };
      }
      const current = (now.data ?? [])[0] as { updated_at: string | null } | undefined;
      if (current && !sameInstant(current.updated_at, updatedAt)) return { ok: false, error: CHANGED_ELSEWHERE };
      return { ok: false, error: LEAD_ONLY };
    }
  } catch (err) {
    logPortalFailure("plan update", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(BOARD);
  return { ok: true, message: "Plan saved." };
}
