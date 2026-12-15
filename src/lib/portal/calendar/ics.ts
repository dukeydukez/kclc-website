// RFC 5545 calendar text for the private feed. Times are written as Toronto
// wall-clock readings with TZID=America/Toronto and a matching VTIMEZONE, so
// 7:00 PM stays 7:00 PM in Google, Apple and Outlook across daylight saving.
// Repeats arrive already expanded (one VEVENT per occurrence, no RRULE).
import type { Occurrence } from "./types";
import { TORONTO, toLocalMs } from "./zone";

/** An occurrence plus the optional text the feed adds. */
export type FeedOccurrence = Occurrence & {
  description?: string | null;
  location?: string | null;
  url?: string | null;
};

const CRLF = "\r\n";
const MAX_OCTETS = 75;
const UID_DOMAIN = "kclcministries.org";
const PROPOSED_PREFIX = "(Proposed) ";

// America/Toronto rules since 2007: second Sunday of March, first Sunday of November.
const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  `TZID:${TORONTO}`,
  `X-LIC-LOCATION:${TORONTO}`,
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:-0500",
  "TZOFFSETTO:-0400",
  "TZNAME:EDT",
  "DTSTART:19700308T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:-0400",
  "TZOFFSETTO:-0500",
  "TZNAME:EST",
  "DTSTART:19701101T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

/** TEXT value escaping (RFC 5545 3.3.11). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();
const octets = (s: string) => encoder.encode(s).length;

/** Folds a content line at 75 octets (RFC 5545 3.1), never inside a character. */
export function foldIcsLine(line: string): string {
  if (octets(line) <= MAX_OCTETS) return line;
  const parts: string[] = [];
  let current = "";
  let limit = MAX_OCTETS;
  for (const ch of line) {
    if (octets(current + ch) > limit) {
      parts.push(current);
      current = "";
      limit = MAX_OCTETS - 1; // continuation lines start with one space
    }
    current += ch;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

const compact = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** 20270314T230000Z */
const utcStamp = (d: Date) => compact(d.toISOString());
/** 20270314T190000, the Toronto wall clock. */
const torontoStamp = (d: Date) => compact(new Date(toLocalMs(d)).toISOString()).replace(/Z$/, "");
/** 20270314, the Toronto date. */
const torontoDay = (d: Date) => torontoStamp(d).slice(0, 8);

/** Overrides for a one-event file: a stable UID and the series repeat. */
type EventOptions = { uid?: string; rrule?: string | null };

function eventLines(o: FeedOccurrence, stamp: string, opts: EventOptions = {}): string[] {
  const proposed = o.status === "proposed";
  const when = o.allDay
    ? [`DTSTART;VALUE=DATE:${torontoDay(o.startsAt)}`, `DTEND;VALUE=DATE:${torontoDay(o.endsAt)}`]
    : [`DTSTART;TZID=${TORONTO}:${torontoStamp(o.startsAt)}`, `DTEND;TZID=${TORONTO}:${torontoStamp(o.endsAt)}`];
  return [
    "BEGIN:VEVENT",
    `UID:${opts.uid ?? `${o.eventId}-${utcStamp(o.startsAt)}`}@${UID_DOMAIN}`,
    `DTSTAMP:${stamp}`,
    ...when,
    ...(opts.rrule ? [`RRULE:${opts.rrule}`] : []),
    `SUMMARY:${escapeIcsText(`${proposed ? PROPOSED_PREFIX : ""}${o.title}`)}`,
    `STATUS:${proposed ? "TENTATIVE" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    ...(o.location ? [`LOCATION:${escapeIcsText(o.location)}`] : []),
    ...(o.description ? [`DESCRIPTION:${escapeIcsText(o.description)}`] : []),
    ...(o.url ? [`URL:${o.url}`] : []),
    "END:VEVENT",
  ];
}

/** A complete VCALENDAR with CRLF endings and folded lines. */
export function buildIcs(events: readonly FeedOccurrence[], calName: string, now: Date = new Date()): string {
  const stamp = utcStamp(now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kingsway Community Life Centre//Staff Portal//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    `X-WR-TIMEZONE:${TORONTO}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...VTIMEZONE,
    ...events.flatMap((o) => eventLines(o, stamp)),
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join(CRLF) + CRLF;
}

/**
 * One event as a file to import once (not a subscription): no calendar name or
 * refresh interval, a stable UID, and the series repeat as an RRULE.
 */
export function buildSingleEventIcs(o: FeedOccurrence, rrule: string | null, now: Date = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kingsway Community Life Centre//Staff Portal//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...VTIMEZONE,
    ...eventLines(o, utcStamp(now), { uid: o.eventId, rrule }),
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join(CRLF) + CRLF;
}

/** 20270314T190000, the Toronto wall clock (no zone suffix). */
export const torontoWallStamp = torontoStamp;
/** 20270314, the Toronto date. */
export const torontoDateStamp = torontoDay;
/** 20270314T230000Z */
export const utcIcsStamp = utcStamp;
