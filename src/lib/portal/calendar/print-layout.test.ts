import { describe, expect, it } from "vitest";
import { buildMonthExport } from "./month-export";
import { NUMERAL_LINES, cellHeight, headFits, cellLines, gridTitle, pageOneCapacity, preachingOf, printNotes, printText, proseTimes, rowBudgets, shortenAtWord, smartQuotes, unconfirmedTime, verseDashes } from "./print-layout";
import type { CalendarEventRow } from "./view";

const NOW = new Date("2027-01-01T15:00:00Z");
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";

const row = (over: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: "e1",
  title: "Youth games night",
  notes: null,
  starts_at: "2027-01-15T00:00:00Z",
  ends_at: "2027-01-15T02:00:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: YOUTH,
  location_id: null,
  support_teams: [],
  priority: null,
  owner_id: "p1",
  ...over,
});

const build = (events: CalendarEventRow[], birthdays: { id: string; fullName: string; preferredName: string | null; month: number; day: number }[] = []) =>
  buildMonthExport({ events, ministries: [{ id: YOUTH, name: "Youth" }], locations: [], birthdays, siteUrl: "" }, "2027-01", {}, NOW);

// Tuesday, January 5, 2027 (EST, UTC-5).
const prayer = (id: string, title: string, hourUtc: number, notes: string | null = null) =>
  row({ id, title, notes, starts_at: `2027-01-05T${String(hourUtc).padStart(2, "0")}:00:00Z`, ends_at: `2027-01-05T${String(hourUtc).padStart(2, "0")}:30:00Z` });

describe("grid text", () => {
  it("drops a time in brackets from a title, since the grid shows the time", () => {
    expect(gridTitle("Morning prayer (6 am)")).toBe("Morning prayer");
    expect(gridTitle("Midday prayer (12 PM)")).toBe("Midday prayer");
    expect(gridTitle("Evening prayer (6:30 pm) online")).toBe("Evening prayer online");
  });

  it("drops a trailing aside, closed or cut off, and keeps the rest whole", () => {
    expect(gridTitle("KLWA rehearsal (Kingsway Levitical Worship Arts)")).toBe("KLWA rehearsal");
    expect(gridTitle("KLWA rehearsal (Kingsway")).toBe("KLWA rehearsal");
    expect(gridTitle("Marriage Enrichment: payment deadline")).toBe("Marriage Enrichment: payment deadline");
  });

  it("shortens a long title at a word, never mid-word or after an open bracket", () => {
    expect(shortenAtWord("Sunday Service: Baby Dedication and Communion", 30)).toBe("Sunday Service: Baby…");
    expect(shortenAtWord("Prayer walk (north end and the park", 14)).toBe("Prayer walk…");
    expect(shortenAtWord("Short", 30)).toBe("Short");
  });

  it("puts an en dash in verse ranges", () => {
    expect(verseDashes("Habakkuk 2:2-3")).toBe("Habakkuk 2:2–3");
    expect(verseDashes("Room 2-3")).toBe("Room 2-3");
  });

  it("reads the preacher from the notes", () => {
    expect(preachingOf("Worship: Team A\nPreaching: Pastor Brown (guest)\nUsher: Marcia")).toBe("Pastor Brown");
    expect(preachingOf("Preaching: Elder Martin")).toBe("Elder Martin");
    expect(preachingOf("Worship: Team A")).toBeNull();
    expect(preachingOf(null)).toBeNull();
  });

  it("marks a start time the roster doubts, but not a doubtful end time", () => {
    expect(unconfirmedTime({ allDay: false, notes: "Confirm the time with Steven." })).toBe(true);
    expect(unconfirmedTime({ allDay: false, notes: "Prayer by phone. Time is approximate." })).toBe(true);
    expect(unconfirmedTime({ allDay: false, notes: "End time is approximate." })).toBe(false);
    expect(unconfirmedTime({ allDay: true, notes: "Confirm the time." })).toBe(false);
  });

  it("never puts an entry below the numeral: a head too wide to sit beside it breaks after the time", () => {
    const presbytery = { key: "p", time: "12 AM?", text: "Presbytery and prayer teams", proposed: false, leadershipOnly: false, unconfirmed: true };
    // "12 AM? Presbytery" won't fit beside a two-digit numeral, so "12 AM?" starts the line and the title runs on beside it.
    expect(headFits(presbytery, 14)).toBe(false);
    expect(cellHeight([presbytery], 14)).toBe(NUMERAL_LINES);
    // Beside a one-digit numeral the time and first word stay together.
    expect(headFits(presbytery, 7)).toBe(true);
    expect(cellHeight([presbytery], 7)).toBe(NUMERAL_LINES);
    expect(cellHeight([], 20)).toBe(NUMERAL_LINES);
    // Bold times are wide: in the January render "9:45 AM Sunday" and "All day Cleaning" dropped below a two-digit numeral.
    const sunday = { key: "s", time: "9:45 AM", text: "Sunday Service", proposed: false, leadershipOnly: false, unconfirmed: false };
    const cleaning = { key: "c", time: "All day", text: "Cleaning Ministry", proposed: false, leadershipOnly: false, unconfirmed: false };
    expect(headFits(sunday, 24)).toBe(false);
    expect(headFits(cleaning, 30)).toBe(false);
    // Past the numeral's three lines, text runs the cell's full width.
    const long = { ...presbytery, time: "7 PM", text: "A very long title that keeps going past the numeral and on down the cell" };
    expect(cellHeight([long], 14)).toBe(5);
  });
});

describe("print text", () => {
  it("curls quotes and apostrophes", () => {
    expect(smartQuotes(`Don't forward. Kings' Kidz. "Write the vision," he said. 'Go.'`)).toBe("Don’t forward. Kings’ Kidz. “Write the vision,” he said. ‘Go.’");
    expect(smartQuotes("(\"Crossover\")")).toBe("(“Crossover”)");
  });

  it("writes times in prose the way the time column does", () => {
    const nb = (s: string) => s.replace(/\u00a0/g, " ");
    expect(nb(proseTimes("10 pm to 12:10 am, prayer 9:45 am, calls at 6 am, 12 pm and 6pm"))).toBe(
      "10 PM to 12:10 AM, prayer 9:45 AM, calls at 6 AM, 12 PM and 6 PM",
    );
    expect(nb(proseTimes("7:00 p.m. sharp"))).toBe("7 PM sharp");
    expect(proseTimes("7 amazing years, Room 12 pmt")).toBe("7 amazing years, Room 12 pmt");
  });

  it("does all three for print", () => {
    expect(printText(`Read Habakkuk 2:2-3 at 6 am. It's "the vision."`).replace(/\u00a0/g, " ")).toBe("Read Habakkuk 2:2–3 at 6 AM. It’s “the vision.”");
  });
});

describe("cellLines", () => {
  it("folds the three daily prayers into one line", () => {
    const exp = build([prayer("m", "Morning prayer (6 am)", 11), prayer("d", "Midday prayer (12 pm)", 17), prayer("e", "Evening prayer (6 pm)", 23)]);
    const lines = cellLines(exp, "2027-01-05", 5);
    expect(lines).toHaveLength(1);
    expect(lines[0].text.replace(/\u00a0/g, " ")).toBe("Prayer 6 AM · 12 PM · 6 PM");
    // It may break after "6 AM" only: "12 PM · 6 PM" stays together.
    expect(lines[0].text).toContain("12\u00a0PM\u00a0·\u00a06\u00a0PM");
    expect(lines[0].text).toContain("6\u00a0AM · ");
  });

  it("leaves prayers alone when one of the three is missing", () => {
    const exp = build([prayer("m", "Morning prayer (6 am)", 11), prayer("e", "Evening prayer (6 pm)", 23)]);
    expect(cellLines(exp, "2027-01-05", 5).map((l) => `${l.time} ${l.text}`)).toEqual(["6 AM Morning prayer", "6 PM Evening prayer"]);
  });

  it("shows who's preaching under a service and marks an unconfirmed time", () => {
    const exp = build([
      row({ id: "sun", title: "Sunday service", notes: "Preaching: Pastor Brown\nWorship: Team A", starts_at: "2027-01-03T16:00:00Z", ends_at: "2027-01-03T18:00:00Z" }),
      row({ id: "late", title: "Presbytery prayer", notes: "Confirm the time.", starts_at: "2027-01-03T05:00:00Z", ends_at: "2027-01-03T06:00:00Z" }),
    ]);
    const lines = cellLines(exp, "2027-01-03", 5);
    expect(lines.find((l) => l.key.startsWith("sun"))?.sub).toBe("Preaching: Pastor Brown");
    const late = lines.find((l) => l.key.startsWith("late"));
    expect(late?.time).toBe("12 AM?");
    expect(late?.unconfirmed).toBe(true);
  });

  it("cuts a busy day to the budget and points to the agenda", () => {
    const busy = Array.from({ length: 7 }, (_, i) =>
      row({ id: `b${i}`, title: `S${i}`, starts_at: `2027-01-10T${14 + i}:00:00Z`, ends_at: `2027-01-10T${15 + i}:00:00Z` }),
    );
    const lines = cellLines(build(busy), "2027-01-10", 5);
    expect(lines).toHaveLength(5);
    expect(lines[4]).toMatchObject({ more: true, text: "+3 more · day by day" });
  });

  it("lists birthdays first, with no place", () => {
    const exp = build([], [{ id: "p1", fullName: "Marcia Brown", preferredName: null, month: 1, day: 20 }]);
    const [line, ...rest] = cellLines(exp, "2027-01-20", 5);
    expect(rest).toEqual([]);
    expect(line.text).toBe("Birthday: Marcia Brown");
    expect(line.time).toBeUndefined();
    expect(line.sub).toBeUndefined();
  });
});

describe("page 1 capacity", () => {
  const LETTER_LANDSCAPE_CONTENT_PT = (8.5 - 0.8) * 72;
  const LINE_PT = 9 * 1.15;

  it("fits a six-week grid under the header, a six-item band (two rows in three columns) and the key", () => {
    const capacity = pageOneCapacity(6, 6);
    // Header 56, band 12 + 2 × 12.5 (six items, three columns), weekday row 13, key 15, six rows of padding at 8 (as measured on the January render).
    const fixed = 56 + 12 + 2 * 12.5 + 13 + 15 + 6 * 8;
    expect(capacity * LINE_PT + fixed).toBeLessThanOrEqual(LETTER_LANDSCAPE_CONTENT_PT);
    expect(capacity).toBeLessThan(pageOneCapacity(6, 0));
    expect(pageOneCapacity(6, 6)).toBeLessThanOrEqual(pageOneCapacity(5, 6));
  });
});

describe("rowBudgets", () => {
  const at = (id: string, day: number, hourUtc: number, title = `Item ${id}`) =>
    row({ id, title, starts_at: `2027-01-${String(day).padStart(2, "0")}T${String(hourUtc).padStart(2, "0")}:00:00Z`, ends_at: `2027-01-${String(day).padStart(2, "0")}T${String(hourUtc + 1).padStart(2, "0")}:00:00Z` });
  const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);

  it("lets a crowded week use the lines quieter weeks leave, so nothing hides while page 1 has room", () => {
    // January 31, 2027 sits alone in the sixth week, with nine one-line items.
    const exp = build(Array.from({ length: 9 }, (_, i) => at(`s${i}`, 31, 13 + i)));
    const budgets = rowBudgets(exp, 0);
    expect(budgets[5]).toBe(9);
    expect(cellLines(exp, "2027-01-31", budgets[5]).some((l) => l.more)).toBe(false);
    expect(sum(budgets)).toBeLessThanOrEqual(pageOneCapacity(6, 0));
  });

  it("never budgets more than page 1 holds with a three-row band, and says '+N more' when it's full", () => {
    const days = [3, 10, 17, 24, 31, 1];
    const exp = build(days.flatMap((d) => Array.from({ length: 12 }, (_, i) => at(`d${d}-${i}`, d, 12 + i))));
    const budgets = rowBudgets(exp, 6);
    expect(sum(budgets)).toBeLessThanOrEqual(pageOneCapacity(6, 6));
    expect(budgets.every((b) => b >= NUMERAL_LINES)).toBe(true);
    const cell = cellLines(exp, "2027-01-31", budgets[5]);
    expect(cell.at(-1)?.more).toBe(true);
    expect(cellHeight(cell, 31)).toBeLessThanOrEqual(budgets[5]);
  });

  it("drops a preacher line before hiding a whole event", () => {
    const exp = build([
      row({ id: "w", title: "Watchnight Service and Baptism", notes: "Preaching: Pastor Brown", starts_at: "2027-01-01T03:00:00Z", ends_at: "2027-01-01T05:10:00Z" }),
      at("x", 1, 11, "Morning prayer: Elder Oakley"),
      at("y", 1, 17, "Midday prayer: Nyasha"),
    ]);
    const all = cellLines(exp, "2027-01-01", 99);
    const tight = cellLines(exp, "2027-01-01", cellHeight(all, 1) - 1);
    expect(tight.some((l) => l.more)).toBe(false);
    expect(tight.map((l) => l.sub)).toEqual([undefined, undefined, undefined]);
    expect(tight).toHaveLength(3);
  });

  it("keeps a Sunday's service and preacher, then timed events, and hides all-day items first", () => {
    // Sunday, January 17, 2027.
    const exp = build([
      row({ id: "md", title: "Marriage Enrichment: payment deadline", all_day: true, starts_at: "2027-01-17T05:00:00Z", ends_at: "2027-01-18T05:00:00Z" }),
      row({ id: "sv", title: "Sunday Service", notes: "Preaching: Pastor Pierre Thompson", starts_at: "2027-01-17T14:45:00Z", ends_at: "2027-01-17T17:15:00Z" }),
      row({ id: "st", title: "All-staff meeting", starts_at: "2027-01-17T17:30:00Z", ends_at: "2027-01-17T18:30:00Z" }),
    ]);
    const all = cellLines(exp, "2027-01-17", 99);
    expect(all).toHaveLength(3);
    const tight = cellLines(exp, "2027-01-17", cellHeight(all, 17) - 1);
    expect(tight.map((l) => l.text)).toEqual(["Sunday Service", "All-staff meeting", "+1 more · day by day"]);
    expect(tight[0].sub).toBe("Preaching: Pastor Pierre Thompson");
    expect(cellHeight(tight, 17)).toBeLessThanOrEqual(cellHeight(all, 17) - 1);
  });

  it("always leaves room for a Sunday's service and preacher", () => {
    const busy = [3, 10, 24, 31, 1].flatMap((d) => Array.from({ length: 6 }, (_, i) => at(`b${d}-${i}`, d, 12 + i)));
    const exp = build([
      row({ id: "md", title: "Marriage Enrichment: payment deadline", all_day: true, starts_at: "2027-01-17T05:00:00Z", ends_at: "2027-01-18T05:00:00Z" }),
      row({ id: "sv", title: "Sunday Service", notes: "Preaching: Pastor Pierre Thompson", starts_at: "2027-01-17T14:45:00Z", ends_at: "2027-01-17T17:15:00Z" }),
      ...Array.from({ length: 5 }, (_, i) => at(`t${i}`, 17, 18 + i)),
      ...busy,
    ]);
    const budgets = rowBudgets(exp, 6);
    const cell = cellLines(exp, "2027-01-17", budgets[3]);
    expect(cell.find((l) => l.text === "Sunday Service")?.sub).toBe("Preaching: Pastor Pierre Thompson");
    expect(cell.at(-1)?.more).toBe(true);
  });

  it("always leaves room for a day's first event, so a cell never shows only '+N more'", () => {
    // January 1, 2027: a three-line first event that starts under the numeral, in a week squeezed by busy weeks below it.
    // Each later week runs a line or two over its share, so it takes the spare lines first, as January's did.
    const busy = [3, 10, 17, 24, 31].flatMap((d) => Array.from({ length: 6 }, (_, i) => at(`b${d}-${i}`, d, 12 + i)));
    const exp = build([
      row({ id: "w", title: "Watchnight Service and Baptism at the main church", starts_at: "2027-01-01T03:00:00Z", ends_at: "2027-01-01T05:10:00Z" }),
      at("x", 1, 11, "Morning prayer: Elder Oakley"),
      at("y", 1, 17, "Midday prayer: Nyasha"),
      ...busy,
    ]);
    const budgets = rowBudgets(exp, 6);
    const cell = cellLines(exp, "2027-01-01", budgets[0]);
    expect(cell[0]?.more).toBeFalsy();
    expect(cell[0]?.text).toContain("Watchnight");
    expect(cellHeight(cell, 1)).toBeLessThanOrEqual(budgets[0]);
  });

  it("keeps a quiet week to its numeral's height", () => {
    const budgets = rowBudgets(build([]), 0);
    expect(budgets).toEqual(Array(6).fill(NUMERAL_LINES));
  });
});

describe("printNotes", () => {
  const exp = build([
    prayer("a", "Morning prayer", 11, "Prayer by phone. Email admin for the line."),
    prayer("b", "Midday prayer", 17, "Prayer by phone. Email admin for the line.\nLeading: Elder Martin."),
    prayer("c", "Evening prayer with Elder Martin", 23, "Prayer by phone. Email admin for the line.\nLeading: Elder Martin."),
    row({ id: "sun", title: "Sunday service", notes: "Worship leader: Dale\nReading: Habakkuk 2:2-3", starts_at: "2027-01-03T16:00:00Z", ends_at: "2027-01-03T18:00:00Z" }),
  ]);
  const notes = printNotes(exp.events);
  const of = (id: string) => notes.byKey.get(exp.events.find((e) => e.eventId === id)?.key ?? "") ?? [];

  it("keeps time caveats with their event, however often they repeat", () => {
    const caveats = build(["x", "y", "z"].map((id, i) => prayer(id, `Prayer ${id}`, 11 + i, "Confirm the time. The roster marks this TBC.")));
    const kept = printNotes(caveats.events);
    expect(kept.common).toEqual([]);
    expect([...kept.byKey.values()].every((l) => l[0]?.text === "Confirm the time. The roster marks this TBC.")).toBe(true);
  });

  it("moves sentences said in three or more events to the month", () => {
    expect(notes.common).toEqual([{ label: "Daily prayer", text: "Prayer by phone. Email admin for the line." }]);
    expect(of("a")).toEqual([]);
  });

  it("names the event a month note belongs to, so it never reads as true of the whole month", () => {
    const sat = (id: string, day: number) =>
      row({ id, title: "Presbytery and prayer teams", notes: "Saturdays, in person.", starts_at: `2027-01-${day}T12:00:00Z`, ends_at: `2027-01-${day}T13:00:00Z` });
    const one = printNotes(build([sat("s1", 12), sat("s2", 19), sat("s3", 26)]).events);
    expect(one.common).toEqual([{ label: "Presbytery and prayer teams", text: "Saturdays, in person." }]);
  });

  it("leaves a note unlabelled only when it spans more than three kinds of event", () => {
    const titles = ["Birthday: A", "Pastor Brown away", "Prison Ministry", "Pastor Dennis away"];
    const wide = printNotes(
      build(titles.map((t, i) => row({ id: `w${i}`, title: t, notes: "From the January roster.", starts_at: `2027-01-${10 + i}T12:00:00Z`, ends_at: `2027-01-${10 + i}T13:00:00Z` }))).events,
    );
    expect(wide.common).toEqual([]);
    // Where the month came from, not a note about it: one source line instead.
    expect(wide.source).toBe("January roster from the church office.");
    expect([...wide.byKey.values()].every((l) => l.length === 0)).toBe(true);
  });

  it("drops 'Leading: X' only when the title already names X", () => {
    expect(of("b")).toEqual([{ label: "Leading", text: "Elder Martin." }]);
    expect(of("c")).toEqual([]);
  });

  it("splits role labels out and dashes verse ranges", () => {
    expect(of("sun")).toEqual([
      { label: "Worship leader", text: "Dale" },
      { label: "Reading", text: "Habakkuk 2:2–3" },
    ]);
  });
});
