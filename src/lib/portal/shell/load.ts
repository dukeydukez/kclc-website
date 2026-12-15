import "server-only";
import { requireAdmin } from "../admin/guard";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import { logPortalFailure } from "../log";
import type { OnlineMe } from "../online/presence";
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
async function loadPlans(session: Promise<CalendarCaller | null>): Promise<boolean> {
  try {
    const caller = await session;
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

/** The approved viewer's profile id and "Show me online" switch. Fails closed to null. */
async function loadMe(session: Promise<CalendarCaller | null>): Promise<OnlineMe | null> {
  try {
    const caller = await session;
    if (!caller) return null;
    const { data, error } = await caller.supabase
      .from("profiles")
      .select("show_online")
      .eq("id", caller.uid)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return { id: caller.uid, showOnline: data.show_online };
  } catch (err) {
    logPortalFailure("shell me", err);
    return null;
  }
}

/**
 * Which optional tabs the shell shows (Admin and Plans), which sections have
 * something new, and who the viewer is for "Online now". Navigation only; every admin and plans page and action checks again.
 */
export async function loadShellViewer(): Promise<ShellViewer> {
  // One session lookup for both readers. Each handles a rejection itself; the empty catch
  // only stops it counting as unhandled before they await it.
  const session = Promise.resolve().then(() => calendarCaller());
  session.catch(() => {});
  const [admin, plans, unread, me] = await Promise.all([
    loadAdmin(),
    loadPlans(session),
    loadUnread(),
    loadMe(session),
  ]);
  return { admin, plans, unread, me };
}
