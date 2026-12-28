"use server";

import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer } from "./viewer";

const targetSchema = z.uuid();

const START_FAILED = "We couldn’t start viewing as them. Please try again.";

/** portal.start_view_as refusals, in the portal's voice. */
const REFUSALS: Record<string, string> = {
  // Not a real Super Admin, not at two-step (aal2), or no session id.
  "42501": "Only a Super Admin signed in with two-step sign-in can view as someone. Sign out, sign in again and try once more.",
  // The target isn't approved, or is the caller.
  "22023": "You can only view as someone else whose account is approved.",
};

/**
 * Starts a read-only view of the portal as `targetId`, for 30 minutes. The
 * database checks everything again (real Super Admin, aal2, approved target, not
 * self) and records the start in the audit log. On success the client loads
 * /portal in full, so the layout renders as the person.
 */
export async function startViewAs(targetId: string): Promise<ActionResult> {
  const target = targetSchema.safeParse(targetId);
  if (!target.success) return { ok: false, error: "We couldn’t find that person." };
  const viewer = await getPortalViewer();
  if (!viewer) return { ok: false, error: "We couldn’t confirm who you are. Please sign in again." };
  // One person at a time: switching goes through Exit. The proxy refuses this POST anyway.
  if (viewer.viewingAs) return { ok: false, error: "Exit the current view first." };
  try {
    const supabase = await createPortalServerClient();
    const { error } = await supabase.schema("portal").rpc("start_view_as", { p_target: target.data });
    if (!error) return { ok: true };
    const refusal = error.code ? REFUSALS[error.code] : undefined;
    if (refusal) return { ok: false, error: refusal };
    logPortalFailure("view-as start", error);
    return { ok: false, error: START_FAILED };
  } catch (err) {
    logPortalFailure("view-as start", err);
    return { ok: false, error: START_FAILED };
  }
}
