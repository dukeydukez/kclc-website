import "server-only";

// The forum uses the same signed-in, approved caller as the calendar, files and
// updates: the cookie-bound client plus the role from portal.my_access(). RLS
// and the forum guards decide every read and write; the admin client is never
// used in forum code.
export { type CalendarCaller as ForumCaller, calendarCaller as forumCaller } from "../calendar/session";

export const logForumFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[portal forum] ${where} failed`, code);
};
