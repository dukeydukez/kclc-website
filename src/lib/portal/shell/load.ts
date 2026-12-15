import "server-only";
import { requireAdmin } from "../admin/guard";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import { logPortalFailure } from "../log";
import type { OnlineMe } from "../online/presence";
import { readOwnShowOnline } from "../online/readOwn";
import { canApprovePlans } from "../plans/load";
import { PLANS_OPEN_TO_STAFF } from "../plans/release";
import { loadUnread } from "../seen/load";
import { ReadFailed } from "../updates/entries";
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

/** Whether the viewer belongs to any active ministry that writes a 2027 plan. */
async function writesAPlan(caller: CalendarCaller): Promise<boolean> {
  const memberships = await caller.supabase.from("ministry_members").select("ministry_id").eq("profile_id", caller.uid);
  if (memberships.error) throw memberships.error;
  const ids = (memberships.data ?? []).map((m) => m.ministry_id);
  if (ids.length === 0) return false;
  const planning = await caller.supabase
    .from("ministries")
    .select("id")
    .in("id", ids)
    .eq("writes_plan", true)
    .eq("archived", false)
    .limit(1);
  if (planning.error) throw planning.error;
  return (planning.data ?? []).length > 0;
}

/**
 * Leadership-or-above (admins included) and plan approvers. Once plans open
 * to staff (PLANS_OPEN_TO_STAFF), also any member of a planning ministry.
 * Fails closed.
 */
async function loadPlans(session: Promise<CalendarCaller | null>, openToStaff: boolean): Promise<boolean> {
  try {
    const caller = await session;
    if (!caller) return false;
    if (caller.leadership) return true;
    if (await canApprovePlans(caller)) return true;
    return openToStaff ? await writesAPlan(caller) : false;
  } catch (err) {
    logPortalFailure("shell plans check", err instanceof ReadFailed ? err.cause : err);
    return false;
  }
}

/** The approved viewer's profile id and "Show me online" switch. Fails closed to null. */
async function loadMe(session: Promise<CalendarCaller | null>): Promise<OnlineMe | null> {
  try {
    const caller = await session;
    if (!caller) return null;
    const showOnline = await readOwnShowOnline(caller.supabase);
    if (showOnline === null) return null;
    return { id: caller.uid, showOnline };
  } catch (err) {
    logPortalFailure("shell me", err);
    return null;
  }
}

/**
 * Which optional tabs the shell shows (Admin and Plans), which sections have
 * something new, and who the viewer is for "Online now". Navigation only; every admin and plans page and action checks again.
 */
export async function loadShellViewer(openToStaff: boolean = PLANS_OPEN_TO_STAFF): Promise<ShellViewer> {
  // One session lookup for both readers. Each handles a rejection itself; the empty catch
  // only stops it counting as unhandled before they await it.
  const session = Promise.resolve().then(() => calendarCaller());
  session.catch(() => {});
  const [admin, plans, unread, me] = await Promise.all([
    loadAdmin(),
    loadPlans(session, openToStaff),
    loadUnread(),
    loadMe(session),
  ]);
  return { admin, plans, unread, me };
}
