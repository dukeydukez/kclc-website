import "server-only";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import type { Viewer } from "./view";

// Updates use the same signed-in, approved caller as the calendar and files:
// the cookie-bound client plus the role from portal.my_access(). RLS decides
// every read and write; the admin client is never used here.
export type UpdatesCaller = CalendarCaller;
export const updatesCaller = calendarCaller;

export const logUpdatesFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[portal updates] ${where} failed`, code);
};

/** The caller plus the ministries they lead. Throws on a read error (callers fail closed). */
export async function viewerOf(caller: UpdatesCaller): Promise<Viewer> {
  const { data, error } = await caller.supabase
    .from("ministry_members")
    .select("ministry_id")
    .eq("profile_id", caller.uid)
    .eq("role", "lead");
  if (error) throw error;
  return {
    uid: caller.uid,
    admin: caller.admin,
    leadership: caller.leadership,
    leadOf: new Set((data ?? []).map((m) => m.ministry_id)),
  };
}
