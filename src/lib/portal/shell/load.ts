import "server-only";
import { requireAdmin } from "../admin/guard";
import { calendarCaller } from "../calendar/session";
import { logPortalFailure } from "../log";
import { loadUnread } from "../seen/load";
import type { ShellViewer } from "./nav";

/** portal.can_administer() for this session. Fails closed. */
async function loadAdmin(): Promise<boolean> {
  try {
    return (await requireAdmin()) !== null;
  } catch (err) {
    logPortalFailure("shell admin check", err);
    return false;
  }
}

/** Leadership-or-above, or the lead of any ministry. Fails closed. */
async function loadPlans(): Promise<boolean> {
  try {
    const caller = await calendarCaller();
    if (!caller) return false;
    if (caller.leadership) return true;
    const { data, error } = await caller.supabase
      .from("ministry_members")
      .select("ministry_id")
      .eq("profile_id", caller.uid)
      .eq("role", "lead")
      .limit(1);
    if (error) throw error;
    return (data ?? []).length > 0;
  } catch (err) {
    logPortalFailure("shell plans check", err);
    return false;
  }
}

/**
 * Which optional tabs the shell shows (Admin and Plans) and which sections have
 * something new. Navigation only; every admin and plans page and action checks again.
 */
export async function loadShellViewer(): Promise<ShellViewer> {
  const [admin, plans, unread] = await Promise.all([loadAdmin(), loadPlans(), loadUnread()]);
  return { admin, plans, unread };
}
