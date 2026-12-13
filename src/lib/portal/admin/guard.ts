import "server-only";
import type { Json } from "../database.types";
import type { ChurchRole, AccountStatus } from "../database.types";
import { createPortalServerClient } from "../supabase/server";

export type PortalClient = Awaited<ReturnType<typeof createPortalServerClient>>;
export type AdminSession = { supabase: PortalClient; uid: string };

export type AdminAuditAction = "auth.ban" | "auth.unban" | "auth.mfa_reset" | "email.approved" | "email.declined";

export type TargetProfile = {
  id: string;
  full_name: string;
  status: AccountStatus;
  church_role: ChurchRole;
  mfa_required_from: string | null;
};

export const NOT_ADMIN = "Only an approved admin can do that.";
export const GENERIC = "Something went wrong. Please try again.";
export const NOT_FOUND = "We couldn't find that person.";

export const logFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[portal admin] ${where} failed`, code);
};

/**
 * The signed-in admin's session client, or null. portal.can_administer() is
 * true only for an approved admin past the two-factor gate; RLS still applies
 * to every query that follows.
 */
export async function requireAdmin(): Promise<AdminSession | null> {
  const supabase = await createPortalServerClient();
  const { data } = await supabase.auth.getUser();
  const uid = data?.user?.id;
  if (!uid) return null;
  const gate = await supabase.schema("portal").rpc("can_administer");
  if (gate.error) {
    logFailure("admin gate", gate.error);
    return null;
  }
  return gate.data === true ? { supabase, uid } : null;
}

const TARGET_COLUMNS = "id, full_name, status, church_role, mfa_required_from";

export async function readTarget(session: AdminSession, profileId: string): Promise<TargetProfile | null> {
  const { data, error } = await session.supabase
    .from("profiles")
    .select(TARGET_COLUMNS)
    .eq("id", profileId)
    .maybeSingle();
  if (error) logFailure("target read", error);
  return (data as TargetProfile | null) ?? null;
}

/** Approved admins right now, or null when the count fails (callers then refuse). */
export async function countApprovedAdmins(session: AdminSession): Promise<number | null> {
  const { count, error } = await session.supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("church_role", "admin")
    .eq("status", "approved");
  if (error || count === null) {
    logFailure("admin count", error);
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

/** Email address for a notification, through portal.profile_contact (admins see every contact). */
export async function contactEmail(session: AdminSession, profileId: string): Promise<string | null> {
  const { data, error } = await session.supabase.schema("portal").rpc("profile_contact", { p_profile: profileId });
  if (error) {
    logFailure("contact read", error);
    return null;
  }
  return data?.[0]?.email || null;
}
