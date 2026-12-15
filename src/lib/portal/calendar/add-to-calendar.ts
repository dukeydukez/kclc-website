// "Add to calendar" for one event: a one-time copy in someone's own Google,
// Apple or Outlook calendar. Unlike the private feed, the copy does not update
// when the event changes. A repeating event is added as the whole series.
//
// Two known differences from the portal's own expansion (occurrences.ts): a
// calendar applies DTEND - DTSTART as elapsed time, so a repeat spanning a
// daylight-saving change lasts an hour more or less than the portal shows; and
// Outlook may move a monthly repeat on the 29th to 31st to the end of shorter
// months, where the portal (and RFC 5545, Google, Apple) skip those months.
import { buildSingleEventIcs, torontoDateStamp, torontoWallStamp, utcIcsStamp } from "./ics";
import type { EventRecurrence, EventStatus } from "./types";
import type { CalendarEventRow } from "./view";
import { DAY_MS, TORONTO, fromLocalMs } from "./zone";

/** What a calendar copy of one event carries. */
export type CalendarCopy = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  recurrence: EventRecurrence;
  /** Toronto date (YYYY-MM-DD), inclusive. */
  recurrenceUntil: string | null;
  status: EventStatus;
  location: string | null;
  notes: string | null;
  url: string | null;
};

/** Google's prefill link breaks past a few thousand characters, so notes are cut to this. */
export const GOOGLE_DETAILS_MAX = 1000;

const GOOGLE_BASE = "https://calendar.google.com/calendar/render";
const PROPOSED_PREFIX = "(Proposed) ";
const PORTAL_LINK_LABEL = "In the KCLC staff portal: ";
const FILENAME_SLUG_MAX = 55;

export function calendarCopyFromRow(row: CalendarEventRow, locationName: string | null, siteUrl: string): CalendarCopy {
  const site = siteUrl.replace(/\/+$/, "");
  return {
    id: row.id,
    title: row.title,
    startsAt: new Date(row.starts_at),
    endsAt: new Date(row.ends_at),
    allDay: row.all_day,
    recurrence: row.recurrence,
    recurrenceUntil: row.recurrence_until,
    status: row.status,
    location: locationName,
    notes: row.notes,
    url: site ? `${site}/portal/calendar/${row.id}` : null,
  };
}

/**
 * The series repeat as an RFC 5545 RRULE value, or null for a one-off. Months
 * without the start's day are skipped, which matches how the portal expands
 * monthly repeats. UNTIL is inclusive: the last second of the Toronto end date
 * in UTC for timed events (DTSTART has a TZID), a plain date for all-day ones.
 */
export function repeatRule(c: CalendarCopy): string | null {
  if (c.recurrence === "none") return null;
  const freq = c.recurrence === "weekly" ? "FREQ=WEEKLY" : "FREQ=MONTHLY";
  if (!c.recurrenceUntil) return freq;
  if (c.allDay) return `${freq};UNTIL=${c.recurrenceUntil.replace(/-/g, "")}`;
  const nextDayLocal = Date.parse(`${c.recurrenceUntil}T00:00:00Z`) + DAY_MS;
  const lastSecond = new Date(fromLocalMs(nextDayLocal).getTime() - 1000);
  return `${freq};UNTIL=${utcIcsStamp(lastSecond)}`;
}

const titleOf = (c: CalendarCopy) => `${c.status === "proposed" ? PROPOSED_PREFIX : ""}${c.title}`;

/** A .ics file holding just this event (or series). */
export function buildEventIcs(c: CalendarCopy, now: Date = new Date()): string {
  return buildSingleEventIcs(
    {
      eventId: c.id,
      title: c.title,
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      allDay: c.allDay,
      status: c.status,
      visibility: "staff",
      ministryId: null,
      description: c.notes,
      location: c.location,
      url: c.url,
    },
    repeatRule(c),
    now,
  );
}

function googleDetails(c: CalendarCopy): string | null {
  const link = c.url ? `${PORTAL_LINK_LABEL}${c.url}` : "";
  const notes = c.notes?.trim() ?? "";
  if (!notes) return link || null;
  if (!link) return clip(notes, GOOGLE_DETAILS_MAX);
  return `${clip(notes, GOOGLE_DETAILS_MAX - link.length - 2)}\n\n${link}`;
}

/** Cuts to `max` UTF-16 units with an ellipsis, never splitting a character. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = "";
  for (const ch of text) {
    if (out.length + ch.length > max - 1) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
}

/**
 * Google shows a UTC UNTIL by its UTC date, so an April 29 Toronto end reads
 * "until Apr 30" (seen on desktop Google Calendar, December 15, 2026). The link
 * gives Google the plain Toronto date instead, which it shows as "until Apr 29"
 * (checked the same day). Google's phone page drops the repeat altogether; the
 * card tells staff to use Apple or Outlook there. The .ics keeps the UTC form.
 */
function googleRepeatRule(c: CalendarCopy): string | null {
  const rule = repeatRule(c);
  if (!rule || !c.recurrenceUntil) return rule;
  return rule.replace(/UNTIL=[0-9TZ]+/, `UNTIL=${c.recurrenceUntil.replace(/-/g, "")}`);
}

/** Google Calendar's "create event" link, prefilled. */
export function googleCalendarUrl(c: CalendarCopy): string {
  const dates = c.allDay
    ? `${torontoDateStamp(c.startsAt)}/${torontoDateStamp(c.endsAt)}`
    : `${torontoWallStamp(c.startsAt)}/${torontoWallStamp(c.endsAt)}`;
  const params = new URLSearchParams({ action: "TEMPLATE", text: titleOf(c), dates, ctz: TORONTO });
  const details = googleDetails(c);
  if (details) params.set("details", details);
  if (c.location) params.set("location", c.location);
  const rule = googleRepeatRule(c);
  if (rule) params.set("recur", `RRULE:${rule}`);
  return `${GOOGLE_BASE}?${params.toString()}`;
}

/** kclc-youth-games-night.ics */
export function icsFilename(title: string): string {
  const slug = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, FILENAME_SLUG_MAX)
    .replace(/^-+|-+$/g, "");
  return `kclc-${slug || "event"}.ics`;
}
