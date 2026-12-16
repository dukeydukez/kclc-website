import { fromLocalMs, toLocalMs, DAY_MS, TORONTO } from "../calendar/zone";

/** The one copy of the alert quiet-hour rules. Wall-clock times are Toronto time. */
export const PUSH_TIME_ZONE = TORONTO;

/** Every night from startHour (evening) to endHour (next morning). */
export const NIGHT_QUIET = { startHour: 21, endHour: 7 } as const;

/** Sunday service: weekday 0 is Sunday. */
export const SUNDAY_SERVICE_QUIET = { weekday: 0, startHour: 9, endHour: 13 } as const;

const HOUR_MS = 60 * 60 * 1000;

/**
 * When the quiet window that covers `now` ends, or null when alerts may go out.
 * Toronto wall-clock maths through Intl only, so the host timezone never
 * matters and both daylight-saving changes are handled by `fromLocalMs`.
 */
export function quietUntil(now: Date): Date | null {
  const local = toLocalMs(now);
  const dayStart = local - (((local % DAY_MS) + DAY_MS) % DAY_MS);
  const hour = (local - dayStart) / HOUR_MS;
  const weekday = new Date(dayStart).getUTCDay();

  if (hour >= NIGHT_QUIET.startHour) {
    return fromLocalMs(dayStart + DAY_MS + NIGHT_QUIET.endHour * HOUR_MS);
  }
  if (hour < NIGHT_QUIET.endHour) {
    return fromLocalMs(dayStart + NIGHT_QUIET.endHour * HOUR_MS);
  }
  if (
    weekday === SUNDAY_SERVICE_QUIET.weekday &&
    hour >= SUNDAY_SERVICE_QUIET.startHour &&
    hour < SUNDAY_SERVICE_QUIET.endHour
  ) {
    return fromLocalMs(dayStart + SUNDAY_SERVICE_QUIET.endHour * HOUR_MS);
  }
  return null;
}

function clock(hour24: number): string {
  const suffix = hour24 >= 12 ? "p.m." : "a.m.";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12} ${suffix}`;
}

/** The Account page line, written from the constants so the copy can't drift. */
export function describeQuietHours(): string {
  return (
    `Alerts wait from ${clock(NIGHT_QUIET.startHour)} to ${clock(NIGHT_QUIET.endHour)}, ` +
    `and on Sundays from ${clock(SUNDAY_SERVICE_QUIET.startHour)} to ${clock(SUNDAY_SERVICE_QUIET.endHour)}, ` +
    `then arrive together.`
  );
}
