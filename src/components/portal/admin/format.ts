// Display helpers for the admin pages. Dates read Month Day, Year in America/Toronto.
import { formatTorontoTime } from "@/lib/portal/calendar/format";

const dayFormat = new Intl.DateTimeFormat("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const stampDay = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Toronto" });

/** "2027-01-31" -> "January 31, 2027". Date-only values are read as UTC so they never shift a day. */
export function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
}

/**
 * A timestamptz in Toronto time, in the house style the calendar and the digest
 * use: "December 13, 2026, 5:40 PM". Never ends in a full stop.
 */
export function formatStamp(iso: string): string {
  const at = new Date(iso);
  return `${stampDay.format(at)}, ${formatTorontoTime(at)}`;
}

/** The roles an admin can grant, in the order the role pickers list them. No `member`: the portal is staff only. */
export const ROLE_LABELS = { super_admin: "Super admin", admin: "Admin", leadership: "Leadership", staff: "Staff" } as const;
export type GrantableRole = keyof typeof ROLE_LABELS;
export const GRANTABLE_ROLES = Object.keys(ROLE_LABELS) as GrantableRole[];
export const STATUS_LABELS = { pending: "Waiting", approved: "Approved", declined: "Declined", suspended: "Suspended" } as const;
export const VISIBILITY_LABELS = { all: "All staff", leadership: "Leadership only", ministry: "Ministry members" } as const;

// The portal's 44px control scale, as the forum, plans and account forms use it.
export const INPUT =
  "min-h-11 rounded border border-line bg-white px-2 py-1.5 text-sm text-darktext focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
export const BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
/** Navy, like every other primary on a light surface. Gold fills are for navy bands only. */
export const PRIMARY = `${BUTTON} bg-navy text-white hover:bg-navy-light`;
export const SECONDARY = `${BUTTON} border border-navy bg-white text-navy hover:bg-offwhite`;
export const DANGER = `${BUTTON} border border-burgundy bg-white text-burgundy hover:bg-burgundy/5`;

/** "Youth, Hospitality and Welcome Team" with each name's last two words joined, so "Team" or "(lead)" never sits alone. */
export function ministryList(names: string[]): string {
  return names.length ? names.map((n) => n.trim().replace(/ (\S+)$/, " $1")).join(", ") : "None";
}

/** The line under a name in People: the role title, plus "· You" on the signed-in admin's own entry (dot glued to the title). */
export function roleLine(roleTitle: string | null, isSelf: boolean): string | null {
  const title = roleTitle?.trim() || null;
  if (!isSelf) return title;
  return title ? `${title}\u00A0· You` : "You";
}
