// America/Toronto wall-clock helpers built on Intl only (no date library), so
// results never depend on the machine's own timezone.
//
// A "local ms" value is a Toronto wall-clock reading encoded as if it were UTC
// (Date.UTC of the Toronto year, month, day, hour...). Arithmetic on it has no
// daylight-saving jumps, which is what repeats need.

export const TORONTO = "America/Toronto";
export const DAY_MS = 24 * 60 * 60 * 1000;

const PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: TORONTO,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hourCycle: "h23",
});

/** Toronto wall-clock reading of an instant, as local ms. */
export function toLocalMs(instant: Date): number {
  const p: Record<string, number> = {};
  for (const { type, value } of PARTS.formatToParts(instant)) {
    if (type !== "literal") p[type] = Number(value);
  }
  return Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
    instant.getUTCMilliseconds(),
  );
}

/**
 * The instant Toronto reads as `localMs`.
 * - A wall-clock time inside the spring-forward gap (2:00 to 2:59 AM on the
 *   March change day) doesn't exist; it resolves to the LATER instant, the way
 *   clocks move: 2:30 AM becomes 3:30 AM EDT.
 * - An ambiguous fall-back time (1:00 to 1:59 AM on the November change day)
 *   takes its first, daylight-time reading.
 */
export function fromLocalMs(localMs: number): Date {
  const offsetAt = (instant: number) => toLocalMs(new Date(instant)) - instant;
  const firstOffset = offsetAt(localMs);
  const secondOffset = offsetAt(localMs - firstOffset);
  const candidates = [localMs - firstOffset, localMs - secondOffset];
  const exact = candidates.filter((c) => toLocalMs(new Date(c)) === localMs);
  return new Date(exact.length > 0 ? Math.min(...exact) : Math.max(...candidates));
}

/** YYYY-MM-DD of a local ms value. */
export function localDateString(localMs: number): string {
  return new Date(localMs).toISOString().slice(0, 10);
}

/** Toronto calendar date (YYYY-MM-DD) of an instant. */
export function torontoDateString(instant: Date): string {
  return localDateString(toLocalMs(instant));
}

/** The instant of Toronto midnight at the start of a YYYY-MM-DD date. */
export function torontoMidnight(date: string): Date {
  return fromLocalMs(Date.parse(`${date}T00:00:00Z`));
}
