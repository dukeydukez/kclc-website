// House date and time formatting in Toronto: "Sunday, March 14, 2027, 7:00 PM".
import { TORONTO, torontoDateString } from "./zone";

const RANGE = " – "; // en dash: house style allows it in ranges, never an em dash

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: TORONTO,
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: TORONTO,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function parts(format: Intl.DateTimeFormat, d: Date): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { type, value } of format.formatToParts(d)) out[type] = value;
  return out;
}

/** "Sunday, March 14, 2027" in Toronto. */
export function formatTorontoDate(d: Date): string {
  const p = parts(DATE_FORMAT, d);
  return `${p.weekday}, ${p.month} ${p.day}, ${p.year}`;
}

/** "7:00 PM" in Toronto. */
export function formatTorontoTime(d: Date): string {
  const p = parts(TIME_FORMAT, d);
  return `${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/**
 * A start–end range in Toronto. All-day ranges show dates only; their end is
 * exclusive (local midnight), so the last day shown is the day before it.
 */
export function formatTorontoRange(start: Date, end: Date, allDay: boolean): string {
  if (allDay) {
    const first = formatTorontoDate(start);
    const last = formatTorontoDate(new Date(end.getTime() - 1));
    return first === last ? first : `${first}${RANGE}${last}`;
  }
  const opening = `${formatTorontoDate(start)}, ${formatTorontoTime(start)}`;
  // Ending exactly at midnight still belongs to the start day: "10:00 PM – 12:00 AM".
  const lastMoment = new Date(end.getTime() - 1);
  if (torontoDateString(start) === torontoDateString(end) || isMidnightAfter(start, end, lastMoment)) {
    return `${opening}${RANGE}${formatTorontoTime(end)}`;
  }
  return `${opening}${RANGE}${formatTorontoDate(end)}, ${formatTorontoTime(end)}`;
}

/** True when `end` is the Toronto midnight that closes the start's own day. */
function isMidnightAfter(start: Date, end: Date, lastMoment: Date): boolean {
  return torontoDateString(lastMoment) === torontoDateString(start) && formatTorontoTime(end) === "12:00 AM";
}
