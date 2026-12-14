import "server-only";

// The file library uses the same signed-in, approved caller as the calendar:
// the cookie-bound client (never the admin client) plus the role from
// portal.my_access(). RLS and the storage policies decide every read and write.
export { type CalendarCaller as FilesCaller, calendarCaller as filesCaller } from "../calendar/session";

export { BUCKET } from "./rules";

export const logFilesFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[portal files] ${where} failed`, code);
};
