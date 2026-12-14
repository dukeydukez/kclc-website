import { describe, expect, it } from "vitest";
import { PLANNING_FORM_URL, quickLinks } from "./links";
import {
  type RawEvent,
  type RawPost,
  buildHome,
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
  it("puts approved events before proposed ones and labels the proposed", () => {
    const out = selectWeekEvents(
      [
        event({ id: "a", title: "Proposed early", status: "proposed", starts_at: "2027-01-05T00:00:00Z", ends_at: "2027-01-05T01:00:00Z" }),
        event({ id: "b", title: "Approved late", starts_at: "2027-01-08T00:00:00Z", ends_at: "2027-01-08T01:00:00Z" }),
        event({ id: "c", title: "Approved early", starts_at: "2027-01-05T00:00:00Z", ends_at: "2027-01-05T01:00:00Z" }),
      ],
      NOW,
      names,
    );
    expect(out.map((e) => e.title)).toEqual(["Approved early", "Approved late", "Proposed early"]);
    expect(out.map((e) => e.proposed)).toEqual([false, false, true]);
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
    { id: "k3", date: "2027-04-25", label: "All-staff meeting (proposed)" },
    { id: "k1", date: "2027-01-03", label: "Past" },
    { id: "k2", date: "2027-01-31", label: "All-staff meeting (proposed)" },
    { id: "k4", date: "2027-01-04", label: "Today" },
  ];

  it("keeps today and later, soonest first, formatted Month Day, Year", () => {
    expect(upcomingKeyDates(rows, "2027-01-04", 3)).toEqual([
      { id: "k4", date: "January 4, 2027", label: "Today" },
      { id: "k2", date: "January 31, 2027", label: "All-staff meeting (proposed)" },
      { id: "k3", date: "April 25, 2027", label: "All-staff meeting (proposed)" },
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
  it("ships with an empty planning form URL until Dwayne supplies it", () => {
    expect(PLANNING_FORM_URL).toBe("");
  });

  it("hides the planning form while its URL is empty", () => {
    const labels = quickLinks({ planningFormUrl: "", brandFolderId: "f1" }).map((l) => l.label);
    expect(labels).not.toContain("2027 planning form");
    expect(labels).toEqual(["Announcement request", "Email signature", "Brand & Media folder"]);
  });

  it("shows the planning form as an external link once set", () => {
    const link = quickLinks({ planningFormUrl: "https://forms.example/plan", brandFolderId: null }).find(
      (l) => l.label === "2027 planning form",
    );
    expect(link).toMatchObject({ href: "https://forms.example/plan", external: true });
  });

  it("links the Brand & Media folder by id, and hides it when the folder isn't visible", () => {
    expect(quickLinks({ planningFormUrl: "", brandFolderId: "abc" }).at(-1)?.href).toBe("/portal/files/abc");
    expect(quickLinks({ planningFormUrl: "", brandFolderId: null }).map((l) => l.label)).not.toContain("Brand & Media folder");
  });
});

describe("buildHome", () => {
  const raw = {
    events: [event()],
    churchPosts: [1, 2, 3, 4].map((n) => post({ id: `c${n}`, created_at: `2027-01-0${n}T10:00:00Z` })),
    ministryPosts: [1, 2, 3, 4, 5, 6].map((n) => post({ id: `m${n}`, ministry_id: "min-youth", created_at: `2027-01-0${n}T10:00:00Z` })),
    keyDates: [{ id: "k", date: "2027-01-31", label: "All-staff meeting (proposed)" }],
    ministries: [{ id: "min-youth", name: "Youth" }],
    brandFolderId: "brand",
  };

  it("takes the latest 3 church-wide and 5 ministry posts, newest first", () => {
    const home = buildHome(raw, NOW, "");
    expect(home.churchPosts.map((p) => p.id)).toEqual(["c4", "c3", "c2"]);
    expect(home.ministryPosts.map((p) => p.id)).toEqual(["m6", "m5", "m4", "m3", "m2"]);
    expect(home.ministryPosts[0]).toMatchObject({ ministry: "Youth", date: "January 6, 2027" });
  });

  it("carries the month theme, today's date and the quick links", () => {
    const home = buildHome(raw, NOW, "");
    expect(home.theme).toEqual({ month: "January", theme: "Consecration" });
    expect(home.todayLabel).toBe("Monday, January 4, 2027");
    expect(home.quickLinks.map((l) => l.href)).toContain("/portal/files/brand");
  });

  it("has no theme outside 2027", () => {
    expect(buildHome(raw, new Date("2026-12-13T15:00:00Z"), "").theme).toBeNull();
  });

  it("copes with empty reads (RLS returning nothing)", () => {
    const home = buildHome(
      { events: [], churchPosts: [], ministryPosts: [], keyDates: [], ministries: [], brandFolderId: null },
      NOW,
      "",
    );
    expect(home).toMatchObject({ events: [], churchPosts: [], ministryPosts: [], keyDates: [] });
    expect(home.quickLinks.map((l) => l.label)).toEqual(["Announcement request", "Email signature"]);
  });
});
