import { describe, expect, it } from "vitest";
import { PROPOSE_EVENT_ENABLED, quickLinks } from "./links";
import {
  type RawEvent,
  type RawPost,
  buildHome,
  greetingFor,
  planCard,
  plainExcerpt,
  selectWeekEvents,
  upcomingKeyDates,
  weekWindow,
} from "./select";

const NOW = new Date("2027-01-04T15:00:00Z"); // Monday, January 4, 2027, 10:00 AM Toronto
const DAY = 24 * 60 * 60 * 1000;
const names = new Map([["min-youth", "Youth"]]);

const event = (o: Partial<RawEvent> = {}): RawEvent => ({
  id: "e1",
  title: "Prayer meeting",
  starts_at: "2027-01-06T00:00:00Z", // January 5, 7:00 PM Toronto
  ends_at: "2027-01-06T01:30:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: null,
  support_teams: [],
  priority: null,
  ...o,
});

const post = (o: Partial<RawPost> = {}): RawPost => ({
  id: "p1",
  title: "Watch Night",
  body: "Join us.",
  ministry_id: null,
  created_at: "2027-01-02T14:00:00Z",
  ...o,
});

describe("weekWindow", () => {
  it("runs from now to exactly seven days later", () => {
    const w = weekWindow(NOW);
    expect(w.from.getTime()).toBe(NOW.getTime());
    expect(w.to.getTime() - w.from.getTime()).toBe(7 * DAY);
  });
});

describe("selectWeekEvents", () => {
  it("sorts by start time only, whatever the status, and labels the proposed", () => {
    const out = selectWeekEvents(
      [
        event({ id: "sun", title: "Sunday service", starts_at: "2027-01-10T14:45:00Z", ends_at: "2027-01-10T17:00:00Z" }),
        event({ id: "sat", title: "Saturday games night", status: "proposed", starts_at: "2027-01-09T23:00:00Z", ends_at: "2027-01-10T01:00:00Z" }),
        event({ id: "tue", title: "Tuesday prayer", starts_at: "2027-01-06T00:00:00Z", ends_at: "2027-01-06T01:00:00Z" }),
      ],
      NOW,
      names,
    );
    expect(out.map((e) => e.title)).toEqual(["Tuesday prayer", "Saturday games night", "Sunday service"]);
    expect(out.map((e) => e.proposed)).toEqual([false, true, false]);
  });

  it("carries the Manifest priority label when the event has one", () => {
    const out = selectWeekEvents([event({ priority: "provision" }), event({ id: "e2" })], NOW, names);
    expect(out.map((e) => e.priority)).toEqual(["Manifest Provision", null]);
  });

  it("never shows declined events", () => {
    expect(selectWeekEvents([event({ status: "declined" })], NOW, names)).toEqual([]);
  });

  it("drops events outside the seven days and keeps one already under way", () => {
    const out = selectWeekEvents(
      [
        event({ id: "past", title: "Past", starts_at: "2027-01-03T00:00:00Z", ends_at: "2027-01-03T01:00:00Z" }),
        event({ id: "later", title: "Later", starts_at: "2027-01-12T00:00:00Z", ends_at: "2027-01-12T01:00:00Z" }),
        event({ id: "now", title: "Under way", starts_at: "2027-01-04T14:00:00Z", ends_at: "2027-01-04T16:00:00Z" }),
      ],
      NOW,
      names,
    );
    expect(out.map((e) => e.title)).toEqual(["Under way"]);
  });

  it("expands a weekly series that started months ago", () => {
    const out = selectWeekEvents(
      [event({ id: "w", title: "Choir rehearsal", recurrence: "weekly", starts_at: "2026-09-02T23:00:00Z", ends_at: "2026-09-03T01:00:00Z" })],
      NOW,
      names,
    );
    expect(out).toHaveLength(1);
    expect(out[0].when).toBe("Wednesday, January 6, 2027, 7:00 PM – 9:00 PM");
  });

  it("names the owning ministry, or Church-wide", () => {
    const out = selectWeekEvents([event({ ministry_id: "min-youth" }), event({ id: "e2" })], NOW, names);
    expect(out.map((e) => e.ministry)).toEqual(["Youth", "Church-wide"]);
  });

  it("formats times in Toronto", () => {
    expect(selectWeekEvents([event()], NOW, names)[0].when).toBe("Tuesday, January 5, 2027, 7:00 PM – 8:30 PM");
  });
});

describe("upcomingKeyDates", () => {
  const rows = [
    { id: "k3", date: "2027-04-25", label: "All-staff meeting (proposed)", is_blackout: true },
    { id: "k1", date: "2027-01-03", label: "Past", is_blackout: false },
    { id: "k2", date: "2027-01-31", label: "All-staff meeting (proposed)", is_blackout: true },
    { id: "k4", date: "2027-01-04", label: "Today", is_blackout: false },
  ];

  it("keeps today and later, soonest first, formatted Month Day, Year, with (proposed) moved to a flag", () => {
    expect(upcomingKeyDates(rows, "2027-01-04", 3)).toEqual([
      { id: "k4", date: "January 4, 2027", label: "Today", proposed: false, blackout: false },
      { id: "k2", date: "January 31, 2027", label: "All-staff meeting", proposed: true, blackout: true },
      { id: "k3", date: "April 25, 2027", label: "All-staff meeting", proposed: true, blackout: true },
    ]);
  });

  it("respects the limit", () => {
    expect(upcomingKeyDates(rows, "2027-01-01", 1)).toHaveLength(1);
  });
});

describe("plainExcerpt", () => {
  it("strips simple formatting and keeps link text", () => {
    expect(plainExcerpt("**Bring** a [friend](https://example.com) to\n\n# Watch Night")).toBe("Bring a friend to Watch Night");
  });

  it("cuts long text on a word with an ellipsis", () => {
    const out = plainExcerpt("word ".repeat(80), 40);
    expect(out.length).toBeLessThanOrEqual(41);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\s…$/);
  });
});

describe("quickLinks", () => {
  it("switches Propose an event on now /portal/calendar/new exists", () => {
    expect(PROPOSE_EVENT_ENABLED).toBe(true);
  });

  it("has no planning form link: plans live in the portal", () => {
    const labels = quickLinks({ brandFolderId: "f1" }).map((l) => l.label);
    expect(labels).toEqual(["Announcement request", "Email signature", "Brand & Media folder"]);
  });

  it("links the Brand & Media folder by id, and hides it when the folder isn't visible", () => {
    expect(quickLinks({ brandFolderId: "abc" }).at(-1)?.href).toBe("/portal/files/abc");
    expect(quickLinks({ brandFolderId: null }).map((l) => l.label)).not.toContain("Brand & Media folder");
  });
});

describe("buildHome", () => {
  const raw = {
    events: [event()],
    churchPosts: [1, 2, 3, 4].map((n) => post({ id: `c${n}`, created_at: `2027-01-0${n}T10:00:00Z` })),
    ministryPosts: [1, 2, 3, 4, 5, 6].map((n) => post({ id: `m${n}`, ministry_id: "min-youth", created_at: `2027-01-0${n}T10:00:00Z` })),
    keyDates: [{ id: "k", date: "2027-01-31", label: "All-staff meeting (proposed)", is_blackout: true }],
    ministries: [{ id: "min-youth", name: "Youth" }],
    brandFolderId: "brand",
  };

  it("takes the latest 3 church-wide and 5 ministry posts, newest first", () => {
    const home = buildHome(raw, NOW);
    expect(home.churchPosts.map((p) => p.id)).toEqual(["c4", "c3", "c2"]);
    expect(home.ministryPosts.map((p) => p.id)).toEqual(["m6", "m5", "m4", "m3", "m2"]);
    expect(home.ministryPosts[0]).toMatchObject({ ministry: "Youth", date: "January 6, 2027" });
  });

  it("carries the month theme, today's date and the quick links", () => {
    const home = buildHome(raw, NOW);
    expect(home.theme).toEqual({ month: "January", theme: "Consecration" });
    expect(home.todayLabel).toBe("Monday, January 4, 2027");
    expect(home.quickLinks.map((l) => l.href)).toContain("/portal/files/brand");
  });

  it("has no theme outside 2027", () => {
    expect(buildHome(raw, new Date("2026-12-13T15:00:00Z")).theme).toBeNull();
  });

  it("greets by first name", () => {
    expect(buildHome({ ...raw, fullName: "Keisha Campbell-Richards" }, NOW).greeting).toBe("Good morning, Keisha");
  });

  const bday = (id: string, month: number, day: number, preferredName: string | null = null) => ({
    id,
    fullName: `Person ${id}`,
    preferredName,
    month,
    day,
  });

  it("lists today's birthdays by display name, marking the viewer's own", () => {
    const home = buildHome(
      { ...raw, viewerId: "me", birthdays: [bday("me", 1, 4, "Sis. Monique"), bday("x", 1, 4), bday("y", 1, 5)] },
      NOW,
    );
    // A preferred name is used whole; otherwise the first name, never the full legal name.
    expect(home.birthdays).toEqual([
      { id: "x", name: "Person", isViewer: false },
      { id: "me", name: "Sis. Monique", isViewer: true },
    ]);
  });

  it("falls back to the greeting's first name, skipping an honorific, and never the full name", () => {
    const people = [
      { id: "a", fullName: "Keisha Campbell-Richards", preferredName: null, month: 1, day: 4 },
      { id: "b", fullName: "Pastor Marcus Reid", preferredName: "  ", month: 1, day: 4 },
      { id: "c", fullName: "Smith, Keisha", preferredName: null, month: 1, day: 4 },
    ];
    const names = buildHome({ ...raw, birthdays: people }, NOW).birthdays.map((b) => b.name);
    expect(names.sort()).toEqual(["", "Keisha", "Marcus"]);
  });

  it("has no birthdays by default", () => {
    expect(buildHome(raw, NOW).birthdays).toEqual([]);
  });

  it("copes with empty reads (RLS returning nothing)", () => {
    const home = buildHome(
      { events: [], churchPosts: [], ministryPosts: [], keyDates: [], ministries: [], brandFolderId: null },
      NOW,
    );
    expect(home).toMatchObject({ events: [], churchPosts: [], ministryPosts: [], keyDates: [] });
    expect(home.quickLinks.map((l) => l.label)).toEqual(["Announcement request", "Email signature"]);
    expect(home.plan).toBeNull();
  });
});

describe("planCard", () => {
  const youth = { ministryId: "m1", name: "Youth", round: "not_started" as const, reviewState: "draft" as const };
  const worship = { ministryId: "m2", name: "Worship", round: "final" as const, reviewState: "with_reviewers" as const };

  it("is null for someone who writes no plan", () => {
    expect(planCard({}, NOW)).toBeNull();
    expect(planCard({ myPlans: [], planDates: null }, NOW)).toBeNull();
  });

  it("shows Initial plans due January 11, 2027 and each plan's label, by name", () => {
    const card = planCard({ myPlans: [youth, worship], planDates: { initial_due: "2027-01-11", revised_due: null, board_signoff: null } }, NOW);
    expect(card).toEqual({
      dateLine: "Initial plans due January 11, 2027",
      plans: [
        { ministryId: "m2", name: "Worship", label: "Final", href: "/portal/plans/m2" },
        { ministryId: "m1", name: "Youth", label: "Not started", href: "/portal/plans/m1" },
      ],
    });
  });

  it("says Draft in progress once a draft has been saved", () => {
    expect(planCard({ myPlans: [{ ...youth, draftSaved: true }], planDates: null }, NOW)?.plans[0].label).toBe("Draft in progress");
  });

  it("says Dates to come from Operations while no date is set", () => {
    expect(planCard({ myPlans: [youth], planDates: null }, NOW)?.dateLine).toBe("Dates to come from Operations");
  });
});

describe("greetingFor", () => {
  const at = (iso: string) => new Date(iso);
  it("follows the Toronto hour, not UTC", () => {
    // 11:59 AM Toronto is 16:59 UTC
    expect(greetingFor(at("2027-01-04T16:59:00Z"), "Keisha")).toBe("Good morning, Keisha");
    expect(greetingFor(at("2027-01-04T17:00:00Z"), "Keisha")).toBe("Good afternoon, Keisha");
    expect(greetingFor(at("2027-01-04T21:59:00Z"), "Keisha")).toBe("Good afternoon, Keisha");
    expect(greetingFor(at("2027-01-04T22:00:00Z"), "Keisha")).toBe("Good evening, Keisha");
    // 1:00 AM Toronto (06:00 UTC): morning runs from midnight to noon
    expect(greetingFor(at("2027-01-05T06:00:00Z"), "Keisha")).toBe("Good morning, Keisha");
  });

  it("uses only the first name", () => {
    expect(greetingFor(at("2027-01-04T15:00:00Z"), "  Mary Anne   Fraser ")).toBe("Good morning, Mary");
  });

  it("uses the whole preferred name when there is one", () => {
    expect(greetingFor(at("2027-01-04T15:00:00Z"), "Monique Brown", "Sis. Monique")).toBe("Good morning, Sis. Monique");
  });

  it("guard: falls back to the first name without a preferred name", () => {
    expect(greetingFor(at("2027-01-04T15:00:00Z"), "Monique Brown", null)).toBe("Good morning, Monique");
    expect(greetingFor(at("2027-01-04T15:00:00Z"), "Monique Brown", "  ")).toBe("Good morning, Monique");
  });

  it("puts a preferred name on one line, with invisible characters removed", () => {
    expect(greetingFor(at("2027-01-04T15:00:00Z"), "Monique Brown", "Sis.\nMo\u200Bnique")).toBe("Good morning, Sis. Monique");
  });

  it("drops the name when it's missing", () => {
    expect(greetingFor(at("2027-01-04T15:00:00Z"), null)).toBe("Good morning");
    expect(greetingFor(at("2027-01-04T15:00:00Z"), "   ")).toBe("Good morning");
  });
});
