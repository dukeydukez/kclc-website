import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer } from "../view-as/viewer";

export type CalendarCaller = {
  supabase: SupabaseClient<Database>;
  uid: string;
  /** super admin, admin or leadership, approved, right now. */
  leadership: boolean;
  admin: boolean;
  /** An approved super admin, right now. */
  superAdmin: boolean;
};

export const logCalendarFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[portal calendar] ${where} failed`, code);
};

/**
 * The approved viewer with their current role from portal.my_access(), or null.
 * While a Super Admin views as someone, uid and the role flags are that person's
 * (my_access() describes the viewed person). Fails closed: any read error means
 * null. RLS still governs every query made with the returned client.
 */
export async function calendarCaller(): Promise<CalendarCaller | null> {
  const viewer = await getPortalViewer();
  if (!viewer) return null;
  const uid = viewer.uid;
  const supabase = await createPortalServerClient();
  const access = await supabase.schema("portal").rpc("my_access");
  if (access.error) {
    logCalendarFailure("access read", access.error);
    return null;
  }
  const me = access.data?.[0];
  if (!me || me.status !== "approved") return null;
  const superAdmin = me.church_role === "super_admin";
  const admin = superAdmin || me.church_role === "admin";
  return { supabase, uid, admin, superAdmin, leadership: admin || me.church_role === "leadership" };
}
