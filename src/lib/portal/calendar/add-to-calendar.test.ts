import { describe, expect, it } from "vitest";
import {
  type CalendarCopy,
  GOOGLE_DETAILS_MAX,
  buildEventIcs,
  calendarCopyFromRow,
  googleCalendarUrl,
  icsFilename,
  repeatRule,
} from "./add-to-calendar";
import type { CalendarEventRow } from "./view";

const STAMP = new Date("2026-12-15T12:00:00Z");

// Sunday, March 14, 2027, 7:00 to 9:00 PM Toronto (EDT).
const copy = (over: Partial<CalendarCopy> = {}): CalendarCopy => ({
  id: "e1",
  title: "Youth games night",
  startsAt: new Date("2027-03-14T23:00:00Z"),
  endsAt: new Date("2027-03-15T01:00:00Z"),
  allDay: false,
  recurrence: "none",
  recurrenceUntil: null,
  status: "confirmed",
  location: "Main church area",
  notes: "Bring snacks",
  url: "https://kclcministries.org/portal/calendar/e1",
  ...over,
});

const unfold = (ics: string) => ics.replace(/\r\n /g, "");
const params = (url: string) => new URL(url).searchParams;

describe("repeatRule", () => {
  it("is null for a one-off event", () => {
    expect(repeatRule(copy())).toBeNull();
  });

  it("ends a timed weekly series at the last second of its Toronto end date, in UTC", () => {
    // June 30, 2027 11:59:59 PM EDT is July 1 03:59:59 UTC.
    expect(repeatRule(copy({ recurrence: "weekly", recurrenceUntil: "2027-06-30" }))).toBe("FREQ=WEEKLY;UNTIL=20270701T035959Z");
  });

  it("takes the UNTIL offset from the end date, not the start (EDT start, EST end)", () => {
    // December 1, 2027 11:59:59 PM EST is December 2 04:59:59 UTC.
    expect(repeatRule(copy({ recurrence: "weekly", recurrenceUntil: "2027-12-01" }))).toBe("FREQ=WEEKLY;UNTIL=20271202T045959Z");
  });

  it("repeats a monthly event on the 31st as plain FREQ=MONTHLY, which skips short months as the portal does", () => {
    const ics = buildEventIcs(copy({ recurrence: "monthly", startsAt: new Date("2027-01-31T23:00:00Z"), endsAt: new Date("2027-02-01T01:00:00Z") }), STAMP);
    expect(ics).toContain("DTSTART;TZID=America/Toronto:20270131T180000\r\n");
    expect(ics).toContain("RRULE:FREQ=MONTHLY\r\n");
  });

  it("uses a date UNTIL for an all-day series", () => {
    expect(repeatRule(copy({ allDay: true, recurrence: "weekly", recurrenceUntil: "2027-06-30" }))).toBe("FREQ=WEEKLY;UNTIL=20270630");
  });

  it("repeats monthly with no end when none is set", () => {
    expect(repeatRule(copy({ recurrence: "monthly" }))).toBe("FREQ=MONTHLY");
  });
});

describe("buildEventIcs", () => {
  it("writes one VEVENT at 7:00 PM Toronto with its location, notes and portal link", () => {
    const ics = unfold(buildEventIcs(copy(), STAMP));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("UID:e1@kclcministries.org\r\n");
    expect(ics).toContain("DTSTART;TZID=America/Toronto:20270314T190000\r\n");
    expect(ics).toContain("DTEND;TZID=America/Toronto:20270314T210000\r\n");
    expect(ics).toContain("BEGIN:VTIMEZONE\r\n");
    expect(ics).toContain("SUMMARY:Youth games night\r\n");
    expect(ics).toContain("LOCATION:Main church area\r\n");
    expect(ics).toContain("DESCRIPTION:Bring snacks\r\n");
    expect(ics).toContain("URL:https://kclcministries.org/portal/calendar/e1\r\n");
    expect(ics.slice(ics.indexOf("BEGIN:VEVENT"))).not.toContain("RRULE");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("is not a subscription: no refresh interval or calendar name", () => {
    const ics = buildEventIcs(copy(), STAMP);
    expect(ics).not.toContain("REFRESH-INTERVAL");
    expect(ics).not.toContain("X-PUBLISHED-TTL");
    expect(ics).not.toContain("X-WR-CALNAME");
  });

  it("carries the whole series as an RRULE", () => {
    const ics = buildEventIcs(copy({ recurrence: "weekly", recurrenceUntil: "2027-06-30" }), STAMP);
    expect(ics).toContain("RRULE:FREQ=WEEKLY;UNTIL=20270701T035959Z\r\n");
  });

  it("marks a proposed event tentative and says so in the title", () => {
    const ics = buildEventIcs(copy({ status: "proposed" }), STAMP);
    expect(ics).toContain("SUMMARY:(Proposed) Youth games night\r\n");
    expect(ics).toContain("STATUS:TENTATIVE\r\n");
  });

  it("writes an all-day event as dates", () => {
    const ics = buildEventIcs(
      copy({ allDay: true, startsAt: new Date("2027-03-14T05:00:00Z"), endsAt: new Date("2027-03-15T04:00:00Z") }),
      STAMP,
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20270314\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20270315\r\n");
  });
});

describe("googleCalendarUrl", () => {
  it("prefills a timed event in Toronto time", () => {
    const url = googleCalendarUrl(copy());
    expect(url.startsWith("https://calendar.google.com/calendar/render?")).toBe(true);
    const p = params(url);
    expect(p.get("action")).toBe("TEMPLATE");
    expect(p.get("text")).toBe("Youth games night");
    expect(p.get("dates")).toBe("20270314T190000/20270314T210000");
    expect(p.get("ctz")).toBe("America/Toronto");
    expect(p.get("location")).toBe("Main church area");
    expect(p.get("details")).toBe("Bring snacks\n\nIn the KCLC staff portal: https://kclcministries.org/portal/calendar/e1");
    expect(p.has("recur")).toBe(false);
  });

  it("uses whole dates for an all-day event, end exclusive", () => {
    const p = params(googleCalendarUrl(copy({ allDay: true, startsAt: new Date("2027-03-14T05:00:00Z"), endsAt: new Date("2027-03-15T04:00:00Z") })));
    expect(p.get("dates")).toBe("20270314/20270315");
  });

  it("adds the repeat and the proposed label", () => {
    const p = params(googleCalendarUrl(copy({ status: "proposed", recurrence: "monthly" })));
    expect(p.get("recur")).toBe("RRULE:FREQ=MONTHLY");
    expect(p.get("text")).toBe("(Proposed) Youth games night");
  });

  it("gives Google the series' last Toronto date, so it doesn't show the UTC day after", () => {
    // Google displays a UTC UNTIL by its UTC date (April 30 for an April 29 end), so the link uses the date.
    const p = params(googleCalendarUrl(copy({ recurrence: "weekly", recurrenceUntil: "2027-04-29" })));
    expect(p.get("recur")).toBe("RRULE:FREQ=WEEKLY;UNTIL=20270429");
    // The calendar file keeps the exact UTC form RFC 5545 needs for a time-zoned start.
    expect(buildEventIcs(copy({ recurrence: "weekly", recurrenceUntil: "2027-04-29" }), STAMP)).toContain("UNTIL=20270430T035959Z");
  });

  it("leaves out an empty location and keeps long notes short enough for a link", () => {
    const p = params(googleCalendarUrl(copy({ location: null, notes: "x".repeat(5000) })));
    expect(p.has("location")).toBe(false);
    const details = p.get("details") ?? "";
    expect(details.length).toBeLessThanOrEqual(GOOGLE_DETAILS_MAX);
    expect(details).toContain("https://kclcministries.org/portal/calendar/e1");
  });

  it("never splits an emoji when it cuts long notes", () => {
    const details = params(googleCalendarUrl(copy({ url: null, notes: "🙏".repeat(800) }))).get("details") ?? "";
    expect(details).not.toContain("\uFFFD");
    expect(details.endsWith("🙏…")).toBe(true);
    expect(details.length).toBeLessThanOrEqual(GOOGLE_DETAILS_MAX);
  });
});

describe("icsFilename", () => {
  it("names the file after the event", () => {
    expect(icsFilename("Youth Games Night!")).toBe("kclc-youth-games-night.ics");
  });

  it("falls back when the title has no letters or digits", () => {
    expect(icsFilename("!!!")).toBe("kclc-event.ics");
  });

  it("keeps the name short", () => {
    expect(icsFilename("a ".repeat(100)).length).toBeLessThanOrEqual(70);
  });
});

describe("calendarCopyFromRow", () => {
  const row: CalendarEventRow = {
    id: "e1",
    title: "Youth games night",
    notes: null,
    starts_at: "2027-03-14T23:00:00Z",
    ends_at: "2027-03-15T01:00:00Z",
    all_day: false,
    recurrence: "weekly",
    recurrence_until: "2027-06-30",
    status: "proposed",
    visibility: "staff",
    ministry_id: null,
    location_id: null,
    support_teams: [],
    priority: null,
    owner_id: null,
  };

  it("links back to the event in the portal", () => {
    expect(calendarCopyFromRow(row, "Main church area", "https://kclcministries.org/")).toMatchObject({
      id: "e1",
      recurrence: "weekly",
      recurrenceUntil: "2027-06-30",
      status: "proposed",
      location: "Main church area",
      url: "https://kclcministries.org/portal/calendar/e1",
    });
  });

  it("has no link when the site address is unknown", () => {
    expect(calendarCopyFromRow(row, null, "").url).toBeNull();
  });
});
