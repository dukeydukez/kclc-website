import "server-only";
import { type CalendarCaller, calendarCaller } from "../calendar/session";

// The forum uses the same signed-in, approved caller as the calendar, files and
// updates: the cookie-bound client plus the role from portal.my_access(). RLS
// and the forum guards decide every read and write; the admin client is never
// used in forum code.

export type ForumCaller = CalendarCaller & {
  /** The session is at aal2. Only read for admins: moderating needs both. */
  aal2: boolean;
};

export const logForumFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[portal forum] ${where} failed`, code);
};

/**
 * The calendar caller plus whether the session is at aal2, which the forum
 * guards require before an admin moderates (portal.session_aal2). Fails closed:
 * a failed check means aal1, so the admin acts as regular staff.
 */
export async function forumCaller(): Promise<ForumCaller | null> {
  const caller = await calendarCaller();
  if (!caller) return null;
  if (!caller.admin) return { ...caller, aal2: false };
  const { data, error } = await caller.supabase.schema("portal").rpc("session_aal2");
  if (error) logForumFailure("aal check", error);
  return { ...caller, aal2: !error && data === true };
}
