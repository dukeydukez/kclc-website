import "server-only";
import { headers } from "next/headers";
import { torontoDate } from "../access";
import { requireAdmin } from "../admin/guard";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import { logPortalFailure } from "../log";
import type { OnlineMe } from "../online/presence";
import { readOwnShowOnline } from "../online/readOwn";
import { canApprovePlans } from "../plans/load";
import { PLANS_OPEN_TO_STAFF } from "../plans/release";
import { loadUnread } from "../seen/load";
import { ReadFailed } from "../updates/entries";
import { createPortalServerClient } from "../supabase/server";
import type { ViewAsBanner, ViewingAs } from "../view-as/state";
import { getPortalViewer } from "../view-as/viewer";
import { targetBlockWarning } from "../view-as/warning";
import type { ShellViewer } from "./nav";

/** Set by src/proxy.ts on the request where it ended a lapsed view. */
const VIEW_ENDED_HEADER = "x-portal-view-ended";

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
 * What would stop the viewed person getting in for real, from portal.my_access()
 * (which describes them while viewing). Null when nothing would, or when the
 * row can't be read: the banner still shows, only the warning goes.
 */
async function loadWarning(target: ViewingAs): Promise<string | null> {
  try {
    const supabase = await createPortalServerClient();
    const { data, error } = await supabase.schema("portal").rpc("my_access");
    if (error) throw error;
    const row = data?.[0];
    if (!row) return null;
    return targetBlockWarning(
      {
        status: row.status,
        churchRole: row.church_role,
        mfaRequiredFrom: row.mfa_required_from,
        detailsAnswered: Boolean(row.details_answered_at),
        sensitiveMember: row.sensitive_member,
        mfaEnrolled: target.mfaEnrolled,
      },
      target.firstName,
      torontoDate(Date.now()),
    );
  } catch (err) {
    logPortalFailure("shell view-as warning", err);
    return null;
  }
}

/** The banner for a live view, or null when the session isn't viewing as anyone. */
async function loadViewAs(): Promise<ViewAsBanner | null> {
  const target = (await getPortalViewer())?.viewingAs;
  if (!target) return null;
  const { id, name, firstName, role, ministries, expiresAt } = target;
  return { id, name, firstName, role, ministries: [...ministries], expiresAt, warning: await loadWarning(target) };
}

/** "expired" when the proxy ended a lapsed view on this request. */
async function loadViewEnded(): Promise<ShellViewer["viewEnded"]> {
  try {
    return (await headers()).get(VIEW_ENDED_HEADER) === "expired" ? "expired" : null;
  } catch (err) {
    logPortalFailure("shell view-ended header", err);
    return null;
  }
}

/**
 * Which optional tabs the shell shows (Admin and Plans), which sections have
 * something new, who the viewer is for "Online now", and the view-as banner.
 * Navigation only; every admin and plans page and action checks again.
 */
export async function loadShellViewer(openToStaff: boolean = PLANS_OPEN_TO_STAFF): Promise<ShellViewer> {
  // One session lookup for both readers. Each handles a rejection itself; the empty catch
  // only stops it counting as unhandled before they await it.
  const session = Promise.resolve().then(() => calendarCaller());
  session.catch(() => {});
  const [admin, plans, unread, me, viewAs, viewEnded] = await Promise.all([
    loadAdmin(),
    loadPlans(session, openToStaff),
    loadUnread(),
    loadMe(session),
    loadViewAs(),
    loadViewEnded(),
  ]);
  return { admin, plans, unread, me, viewAs, viewEnded };
}
