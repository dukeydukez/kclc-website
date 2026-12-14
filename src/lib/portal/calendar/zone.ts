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
 * The instant Toronto reads as `localMs`. A wall-clock time inside the spring
 * gap resolves to a nearby instant; an ambiguous fall-back time resolves to one
 * of its two readings.
 */
export function fromLocalMs(localMs: number): Date {
  const offsetAt = (instant: number) => toLocalMs(new Date(instant)) - instant;
  const firstOffset = offsetAt(localMs);
  const guess = localMs - firstOffset;
  const secondOffset = offsetAt(guess);
  return new Date(secondOffset === firstOffset ? guess : localMs - secondOffset);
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
