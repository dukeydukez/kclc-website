// Database refusals from event writes, turned into form messages. Database
// text never reaches the page except the blackout label, which the trigger
// builds from key_dates.label for exactly this purpose.
import type { BlackoutHit } from "./blackouts";

export const GENERIC = "Something went wrong. Please try again.";
export const FIX_FIELDS = "Check the highlighted fields.";
/** portal.guard_event raises this, errcode 23514, followed by the key date's label. */
export const BLACKOUT_PREFIX = "This date is reserved: ";
const NOT_YOUR_MINISTRY = "You can only propose events for ministries you belong to.";

export type WriteFailure = { error: string; fieldErrors?: Record<string, string> };
type DbError = { code?: string; message?: string } | null | undefined;

const LONG_DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const longDate = (date: string) => LONG_DATE.format(new Date(`${date}T00:00:00Z`));

export function mapEventWriteError(err: DbError): WriteFailure {
  const code = err?.code ?? "";
  const message = err?.message ?? "";
  if (code === "23514" && message.startsWith(BLACKOUT_PREFIX)) {
    return { error: FIX_FIELDS, fieldErrors: { startDate: `${message.trim()}. Choose another date.` } };
  }
  if (code === "42501") {
    if (/row-level security/.test(message) || /not a member of that ministry/.test(message)) {
      return { error: FIX_FIELDS, fieldErrors: { ministryId: NOT_YOUR_MINISTRY } };
    }
    if (/confirm or decline/.test(message)) return { error: "Only leadership can approve or decline events." };
    if (/make an event public/.test(message)) {
      return { error: FIX_FIELDS, fieldErrors: { visibility: "Choose Staff or Leadership only." } };
    }
    return { error: "You don’t have permission to do that." };
  }
  return { error: GENERIC };
}

/** The app-side refusal when a later repeat covers a blackout date. */
export function blackoutRefusal(hits: readonly BlackoutHit[]): string {
  const [first, ...rest] = hits;
  const more = rest.length > 0 ? `, and ${rest.length} more` : "";
  return `A repeat lands on a reserved date: ${first.label}, ${longDate(first.date)}${more}. Change the dates or end the repeat sooner.`;
}

/**
 * Field errors for blackout hits: the first date goes on the start date (as
 * the trigger would refuse it), a later repeat on the repeat end date.
 */
export function blackoutFieldErrors(hits: readonly BlackoutHit[], firstDate: string): Record<string, string> | null {
  if (hits.length === 0) return null;
  const [first] = hits;
  return first.date === firstDate
    ? { startDate: `${BLACKOUT_PREFIX}${first.label}. Choose another date.` }
    : { recurrenceUntil: blackoutRefusal(hits) };
}
