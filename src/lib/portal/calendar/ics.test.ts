import { describe, expect, it } from "vitest";
import { type FeedOccurrence, buildIcs, escapeIcsText, foldIcsLine } from "./ics";

const STAMP = new Date("2026-12-13T12:00:00Z");

const occ = (over: Partial<FeedOccurrence> = {}): FeedOccurrence => ({
  eventId: "evt-1",
  title: "Prayer meeting",
  startsAt: new Date("2027-03-14T23:00:00Z"),
  endsAt: new Date("2027-03-15T00:30:00Z"),
  allDay: false,
  status: "confirmed",
  visibility: "staff",
  ministryId: null,
  ...over,
});

const unfold = (ics: string) => ics.replace(/\r\n /g, "");

describe("buildIcs", () => {
  it("buildIcs emits 7:00 PM DTSTART;TZID=America/Toronto for March 14, 2027", () => {
    const ics = buildIcs([occ()], "KCLC staff calendar", STAMP);
    expect(ics).toContain("DTSTART;TZID=America/Toronto:20270314T190000\r\n");
    expect(ics).toContain("DTEND;TZID=America/Toronto:20270314T203000\r\n");
    expect(ics).toContain("BEGIN:VTIMEZONE\r\nTZID:America/Toronto\r\n");
  });

  it("escapes commas and semicolons", () => {
    const ics = buildIcs([occ({ title: "Food, fellowship; prayer", description: "Bring a dish, a friend; and a\\ smile\nSee you" })], "KCLC", STAMP);
    expect(ics).toContain("SUMMARY:Food\\, fellowship\\; prayer\r\n");
    expect(unfold(ics)).toContain("DESCRIPTION:Bring a dish\\, a friend\\; and a\\\\ smile\\nSee you\r\n");
  });

  it("folds a 200-char description", () => {
    const ics = buildIcs([occ({ description: "a".repeat(200) })], "KCLC", STAMP);
    const lines = ics.split("\r\n");
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(unfold(ics)).toContain(`DESCRIPTION:${"a".repeat(200)}\r\n`);
  });

  it("uses CRLF line endings only and wraps everything in one VCALENDAR", () => {
    const ics = buildIcs([occ()], "KCLC", STAMP);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("prefixes proposed events and marks them tentative", () => {
    const ics = buildIcs([occ({ status: "proposed" })], "KCLC", STAMP);
    expect(ics).toContain("SUMMARY:(Proposed) Prayer meeting\r\n");
    expect(ics).toContain("STATUS:TENTATIVE\r\n");
  });

  it("gives each occurrence its own stable UID and a UTC DTSTAMP", () => {
    const ics = buildIcs([occ(), occ({ startsAt: new Date("2027-03-21T23:00:00Z"), endsAt: new Date("2027-03-22T00:30:00Z") })], "KCLC", STAMP);
    const uids = ics.split("\r\n").filter((l) => l.startsWith("UID:"));
    expect(uids).toEqual(["UID:evt-1-20270314T230000Z@kclcministries.org", "UID:evt-1-20270321T230000Z@kclcministries.org"]);
    expect(ics).toContain("DTSTAMP:20261213T120000Z\r\n");
  });

  it("writes all-day events as DATE values with an exclusive end", () => {
    const ics = buildIcs(
      [occ({ allDay: true, startsAt: new Date("2027-01-31T05:00:00Z"), endsAt: new Date("2027-02-01T05:00:00Z") })],
      "KCLC",
      STAMP,
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20270131\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20270201\r\n");
  });

  it("names the calendar and adds location and link when given", () => {
    const ics = buildIcs([occ({ location: "Main church area", url: "https://kclcministries.org/portal/calendar/evt-1" })], "KCLC staff", STAMP);
    expect(ics).toContain("X-WR-CALNAME:KCLC staff\r\n");
    expect(ics).toContain("LOCATION:Main church area\r\n");
    expect(unfold(ics)).toContain("URL:https://kclcministries.org/portal/calendar/evt-1\r\n");
  });
});

describe("foldIcsLine", () => {
  it("never splits a multi-byte character", () => {
    const line = `SUMMARY:${"é".repeat(60)}`;
    const parts = foldIcsLine(line).split("\r\n");
    expect(parts.every((p) => new TextEncoder().encode(p).length <= 75)).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join("")).toBe(line);
  });

  it("leaves short lines alone", () => {
    expect(foldIcsLine("VERSION:2.0")).toBe("VERSION:2.0");
  });
});

describe("escapeIcsText", () => {
  it("escapes backslash, semicolon, comma and new lines", () => {
    expect(escapeIcsText("a\\b;c,d\r\ne")).toBe("a\\\\b\\;c\\,d\\ne");
  });
});

describe("buildIcs all-day entries", () => {
  it("writes a birthday as a one-day all-day event with an exclusive end, across the year end", () => {
    const ics = buildIcs([], "KCLC", STAMP, [{ uid: "birthday-p1-2027", date: "2027-12-31", title: "Happy Birthday, Sis. Monique" }]);
    expect(ics).toContain(
      [
        "BEGIN:VEVENT",
        "UID:birthday-p1-2027@kclcministries.org",
        "DTSTAMP:20261213T120000Z",
        "DTSTART;VALUE=DATE:20271231",
        "DTEND;VALUE=DATE:20280101",
        "SUMMARY:Happy Birthday\\, Sis. Monique",
      ].join("\r\n"),
    );
    const vevent = ics.slice(ics.indexOf("BEGIN:VEVENT"), ics.indexOf("END:VEVENT"));
    expect(vevent).not.toMatch(/DESCRIPTION|LOCATION|URL:|RRULE|\(Proposed\)/);
  });

  it("ends Feb 28 on Mar 1 in a non-leap year and Feb 29 on Mar 1 in a leap year", () => {
    const ics = buildIcs([], "KCLC", STAMP, [
      { uid: "a", date: "2027-02-28", title: "A" },
      { uid: "b", date: "2028-02-29", title: "B" },
    ]);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270228\r\nDTEND;VALUE=DATE:20270301\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20280229\r\nDTEND;VALUE=DATE:20280301\r\n");
  });

  it("folds a long birthday title", () => {
    const ics = buildIcs([], "KCLC", STAMP, [{ uid: "a", date: "2027-05-01", title: `Happy Birthday, ${"N".repeat(120)}` }]);
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(unfold(ics)).toContain(`SUMMARY:Happy Birthday\\, ${"N".repeat(120)}\r\n`);
  });
});
