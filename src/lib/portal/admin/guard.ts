import "server-only";
import type { Json } from "../database.types";
import type { ChurchRole, AccountStatus } from "../database.aliases";
import { createPortalAdminClient } from "../supabase/admin";
import { createPortalServerClient } from "../supabase/server";
import { errorCode } from "../log";
import { getPortalViewer, serviceRoleRefusal } from "../view-as/viewer";

export type PortalClient = Awaited<ReturnType<typeof createPortalServerClient>>;
/**
 * `uid` is whose admin screens these are (the viewed person while a Super Admin
 * views as someone); `realUid` is who is signed in. "Not yourself" checks on
 * writes compare against realUid.
 */
export type AdminSession = { supabase: PortalClient; uid: string; realUid: string };

export type AdminAuditAction = "auth.ban" | "auth.unban" | "auth.mfa_reset" | "email.approved" | "email.declined";

export type TargetProfile = {
  id: string;
  full_name: string;
  status: AccountStatus;
  church_role: ChurchRole;
  mfa_required_from: string | null;
  approved_at: string | null;
};

export const NOT_ADMIN = "Only an approved admin can do that.";
export const NOT_SUPER_ADMIN = "Only a super admin can do that.";
export const GENERIC = "Something went wrong. Please try again.";
export const NOT_FOUND = "We couldn’t find that person.";
export const NEEDS_AAL2 = "Turn on two-step sign-in for your account before using this action.";

export const logFailure = (where: string, err: unknown) => {
  console.error(`[portal admin] ${where} failed`, errorCode(err));
};

/**
 * The admin's session client, or null. portal.can_administer() is true only
 * for an approved admin past the two-factor gate; RLS still applies to every
 * query that follows. While viewing as someone, uid and the gate are theirs.
 */
export async function requireAdmin(): Promise<AdminSession | null> {
  const viewer = await getPortalViewer();
  if (!viewer) return null;
  const uid = viewer.uid;
  const supabase = await createPortalServerClient();
  const gate = await supabase.schema("portal").rpc("can_administer");
  if (gate.error) {
    logFailure("admin gate", gate.error);
    return null;
  }
  return gate.data === true ? { supabase, uid, realUid: viewer.realUid } : null;
}

/**
 * The signed-in super admin's session client, or null. portal.can_manage_people()
 * is true only for an approved super admin past the two-factor gate. Every
 * people-management action and page goes through this, not requireAdmin().
 */
export async function requireSuperAdmin(): Promise<AdminSession | null> {
  const viewer = await getPortalViewer();
  if (!viewer) return null;
  const uid = viewer.uid;
  const supabase = await createPortalServerClient();
  const session = { supabase, uid, realUid: viewer.realUid };
  return (await isSuperAdmin(session)) ? session : null;
}

/** portal.can_manage_people() for a session already past requireAdmin(). Fails closed. */
export async function isSuperAdmin(session: AdminSession): Promise<boolean> {
  const gate = await session.supabase.schema("portal").rpc("can_manage_people");
  if (gate.error) {
    logFailure("super admin gate", gate.error);
    return false;
  }
  return gate.data === true;
}

/**
 * True only when the admin's own session is at aal2 (portal.session_aal2 reads
 * the verified JWT). can_administer() admits aal1 during the notice period, so
 * service-role work (bans, two-step resets) checks this as well.
 */
export async function requireAal2(session: AdminSession): Promise<boolean> {
  const { data, error } = await session.supabase.schema("portal").rpc("session_aal2");
  if (error) logFailure("aal check", error);
  return !error && data === true;
}

const TARGET_COLUMNS = "id, full_name, status, church_role";

/**
 * The target's shared columns, plus the two-step date and approval stamp from
 * portal.admin_profile_facts (other people's security columns aren't selectable
 * by `authenticated` since migration 0800). Null when either read fails.
 */
export async function readTarget(session: AdminSession, profileId: string): Promise<TargetProfile | null> {
  const [row, facts] = await Promise.all([
    session.supabase.from("profiles").select(TARGET_COLUMNS).eq("id", profileId).maybeSingle(),
    session.supabase.schema("portal").rpc("admin_profile_facts", { p_profile: profileId }),
  ]);
  if (row.error || facts.error) {
    logFailure("target read", row.error ?? facts.error);
    return null;
  }
  const fact = facts.data?.[0];
  if (!row.data || !fact) return null;
  return { ...row.data, mfa_required_from: fact.mfa_required_from, approved_at: fact.approved_at };
}

/** Approved super admins right now, or null when the count fails (callers then refuse). */
export async function countApprovedSuperAdmins(session: AdminSession): Promise<number | null> {
  const { count, error } = await session.supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("church_role", "super_admin")
    .eq("status", "approved");
  if (error || count === null) {
    logFailure("super admin count", error);
    return null;
  }
  return count;
}

/** Writes an audit row through portal.log_admin_action. Returns false on failure (logged). */
export async function logAdminAction(
  session: AdminSession,
  action: AdminAuditAction,
  target: string,
  detail: Record<string, Json>,
): Promise<boolean> {
  const { error } = await session.supabase
    .schema("portal")
    .rpc("log_admin_action", { p_action: action, p_target: target, p_detail: detail });
  if (error) {
    logFailure(`audit ${action}`, error);
    return false;
  }
  return true;
}

/**
 * Admin work that has no database row of its own to audit from. Ministry renames
 * and archives are audited by the database (portal.audit_ministry_change).
 */
export type AdminEventAction = "digest.manual_send";

/**
 * Writes an audit row through the service role, with the signed-in person
 * (session.realUid, from the verified session) as actor. Signed-in callers can't
 * execute portal.log_admin_event (20261231000100), so an admin can't log events
 * that never happened. Refused while viewing as someone, before the admin client
 * is built. Callers must have passed their own gate first. Never throws; returns
 * false on failure (logged), so the audit can't undo the work.
 */
export async function logAdminEvent(
  session: AdminSession,
  action: AdminEventAction,
  targetType: string,
  targetId: string | null,
  detail: Record<string, Json>,
): Promise<boolean> {
  try {
    if (await serviceRoleRefusal()) {
      logFailure(`audit ${action}`, new Error("refused while viewing"));
      return false;
    }
    const { error } = await createPortalAdminClient()
      .from("audit_log")
      .insert({ actor_id: session.realUid, action, target_type: targetType, target_id: targetId, detail });
    if (error) {
      logFailure(`audit ${action}`, error);
      return false;
    }
    return true;
  } catch (err) {
    logFailure(`audit ${action}`, err);
    return false;
  }
}

/** Email address for a notification, through portal.profile_contact (admins see every contact). */
export async function contactEmail(session: AdminSession, profileId: string): Promise<string | null> {
  const { data, error } = await session.supabase.schema("portal").rpc("profile_contact", { p_profile: profileId });
  if (error) {
    logFailure("contact read", error);
    return null;
  }
  return data?.[0]?.email || null;
}
