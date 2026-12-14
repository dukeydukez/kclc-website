// Dev-only rows for the /events preview (Design Office captures). Invented
// events and copy; dates are set from `now` so they always sit in the window.
import type { PublicCalendarRow } from "./view";
import { DAY_MS, fromLocalMs, torontoDateString } from "@/lib/portal/calendar/zone";

const HOUR_MS = 60 * 60 * 1000;

/** `hours` past Toronto midnight, `days` days from today (wall clock, so daylight saving holds). */
function at(now: Date, days: number, hours: number): Date {
  return fromLocalMs(Date.parse(`${torontoDateString(now)}T00:00:00Z`) + days * DAY_MS + hours * HOUR_MS);
}

/** The next Sunday on or after today, as a day offset. */
function daysToSunday(now: Date): number {
  const day = new Date(`${torontoDateString(now)}T12:00:00Z`).getUTCDay();
  return (7 - day) % 7;
}

export function previewEventRows(now: Date): PublicCalendarRow[] {
  const sunday = daysToSunday(now);
  const row = (id: string, fields: Omit<PublicCalendarRow, "id">): PublicCalendarRow => ({ id, ...fields });
  return [
    row("00000000-0000-4000-8000-000000000001", {
      title: "Sunday worship",
      publicSummary: "Opening prayer at 9:45 AM, then worship and the Word. Everyone is welcome.",
      startsAt: at(now, sunday, 10),
      endsAt: at(now, sunday, 12),
      allDay: false,
      recurrence: "weekly",
      recurrenceUntil: null,
      locationName: "Main church area",
      ministryName: null,
    }),
    row("00000000-0000-4000-8000-000000000002", {
      title: "Youth night: games, food and a short talk",
      publicSummary: "For ages 12 to 18. Bring a friend; pizza is on us.",
      startsAt: at(now, sunday + 19, 19),
      endsAt: at(now, sunday + 19, 21),
      allDay: false,
      recurrence: "monthly",
      recurrenceUntil: null,
      locationName: "Main church area",
      ministryName: "Youth Ministry",
    }),
    row("00000000-0000-4000-8000-000000000003", {
      title: "Community food drive",
      publicSummary: "Drop off non-perishable food at the church any time during the day. Keisha and the outreach team will be there to help.",
      startsAt: at(now, sunday + 13, 0),
      endsAt: at(now, sunday + 14, 0),
      allDay: true,
      recurrence: "none",
      recurrenceUntil: null,
      locationName: "Main church area",
      ministryName: "Outreach",
    }),
    row("00000000-0000-4000-8000-000000000004", {
      title: "Women’s prayer breakfast",
      publicSummary: null,
      startsAt: at(now, sunday + 20, 9),
      endsAt: at(now, sunday + 20, 11),
      allDay: false,
      recurrence: "none",
      recurrenceUntil: null,
      locationName: "Off-site",
      ministryName: "Women’s Ministry",
    }),
    row("00000000-0000-4000-8000-000000000005", {
      title: "Bible study online",
      publicSummary: "We read through the Gospel of John together, one chapter a week.",
      startsAt: at(now, sunday + 3, 19),
      endsAt: at(now, sunday + 3, 20),
      allDay: false,
      recurrence: "weekly",
      recurrenceUntil: null,
      locationName: "Online",
      ministryName: null,
    }),
  ];
}
