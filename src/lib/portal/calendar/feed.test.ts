import { describe, expect, it, vi } from "vitest";
import { toBirthdayPeople } from "../birthdays/dates";
import { type FeedDeps, type FeedEventRow, feedResponse, feedWindow, filterFeedEvents, parseFeedToken } from "./feed";
import type { Occurrence } from "./types";

const occ = (over: Partial<Occurrence>): Occurrence => ({
  eventId: "e",
  title: "Event",
  startsAt: new Date("2027-03-14T23:00:00Z"),
  endsAt: new Date("2027-03-15T00:00:00Z"),
  allDay: false,
  status: "confirmed",
  visibility: "staff",
  ministryId: "youth",
  ...over,
});

describe("filterFeedEvents", () => {
  const events = [
    occ({ eventId: "staff" }),
    occ({ eventId: "leaders", visibility: "leadership" }),
    occ({ eventId: "declined", status: "declined" }),
    occ({ eventId: "proposed", status: "proposed" }),
    occ({ eventId: "worship", ministryId: "worship" }),
    occ({ eventId: "church", ministryId: null }),
  ];

  it("feed excludes leadership events for a staff token", () => {
    const ids = filterFeedEvents(events, false, null).map((o) => o.eventId);
    expect(ids).not.toContain("leaders");
    expect(ids).toEqual(["staff", "proposed", "worship", "church"]);
  });

  it("keeps leadership events for a leadership token and always drops declined", () => {
    const ids = filterFeedEvents(events, true, null).map((o) => o.eventId);
    expect(ids).toEqual(["staff", "leaders", "proposed", "worship", "church"]);
  });

  it("applies the ministry filter when set, keeping church-wide events", () => {
    expect(filterFeedEvents(events, false, ["youth"]).map((o) => o.eventId)).toEqual(["staff", "proposed", "church"]);
  });

  it("an empty filter means every ministry", () => {
    expect(filterFeedEvents(events, false, []).map((o) => o.eventId)).toEqual(["staff", "proposed", "worship", "church"]);
  });
});

describe("parseFeedToken", () => {
  const token = "A".repeat(43);
  it("accepts the 43-character token with or without .ics", () => {
    expect(parseFeedToken(token)).toBe(token);
    expect(parseFeedToken(`${token}.ics`)).toBe(token);
  });
  it("refuses anything else", () => {
    expect(parseFeedToken("short.ics")).toBeNull();
    expect(parseFeedToken(`${"A".repeat(42)}/.ics`)).toBeNull();
    expect(parseFeedToken(`${token}'; drop`)).toBeNull();
  });
});

describe("feedWindow", () => {
  it("runs 30 days back to 12 months forward", () => {
    const w = feedWindow(new Date("2027-01-15T12:00:00Z"));
    expect(w.from.toISOString()).toBe("2026-12-16T12:00:00.000Z");
    expect(w.to.toISOString()).toBe("2028-01-15T12:00:00.000Z");
  });
});

const TOKEN = "Tk".repeat(21) + "x";
const NOW = new Date("2027-03-01T12:00:00Z");

const row = (over: Partial<FeedEventRow>): FeedEventRow => ({
  id: "e1",
  title: "Sunday prayer",
  notes: null,
  starts_at: "2027-03-14T23:00:00Z",
  ends_at: "2027-03-15T00:00:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: "youth",
  location_id: "main",
  support_teams: [],
  ...over,
});

function deps(over: Partial<FeedDeps> = {}): FeedDeps & { windows: unknown[] } {
  const windows: unknown[] = [];
  return {
    windows,
    findFeed: async () => ({ profileId: "p1", ministryIds: null, includeBirthdays: false }),
    loadBirthdays: async () => [],
    findOwner: async () => ({ status: "approved", churchRole: "staff", mfaRequiredFrom: null }),
    hasVerifiedTotp: async () => false,
    loadEvents: async (w) => {
      windows.push(w);
      return [row({}), row({ id: "lead", title: "Board prep", visibility: "leadership" }), row({ id: "p", title: "Picnic", status: "proposed" })];
    },
    loadLocations: async () => [{ id: "main", name: "Main church area" }],
    siteUrl: "https://kclcministries.org",
    ...over,
  };
}

describe("feedResponse", () => {
  it("unknown token: 404", async () => {
    const res = await feedResponse(`${TOKEN}.ics`, deps({ findFeed: async () => null }), NOW);
    expect(res.status).toBe(404);
  });

  it("malformed token: 404 without touching the database", async () => {
    let called = false;
    const res = await feedResponse("nope", deps({ findFeed: async () => ((called = true), null) }), NOW);
    expect(res.status).toBe(404);
    expect(called).toBe(false);
  });

  it.each(["pending", "suspended", "declined"] as const)("an owner who is %s gets 404", async (status) => {
    const res = await feedResponse(TOKEN, deps({ findOwner: async () => ({ status, churchRole: "leadership", mfaRequiredFrom: null }) }), NOW);
    expect(res.status).toBe(404);
  });

  describe("two-step sign-in", () => {
    const leader = (mfaRequiredFrom: string | null) => async () => ({ status: "approved" as const, churchRole: "leadership" as const, mfaRequiredFrom });
    const today = () => NOW.toISOString().slice(0, 10);

    it("past the two-step date without a verified factor: 404", async () => {
      const res = await feedResponse(TOKEN, deps({ findOwner: leader("2026-01-01"), hasVerifiedTotp: async () => false }), NOW);
      expect(res.status).toBe(404);
    });

    it("on the two-step date itself without a verified factor: 404", async () => {
      const res = await feedResponse(TOKEN, deps({ findOwner: leader(today()), hasVerifiedTotp: async () => false }), NOW);
      expect(res.status).toBe(404);
    });

    it("past the two-step date with a verified factor: served", async () => {
      const res = await feedResponse(TOKEN, deps({ findOwner: leader("2026-01-01"), hasVerifiedTotp: async () => true }), NOW);
      expect(res.status).toBe(200);
    });

    it("before the two-step date: served without a factor lookup", async () => {
      let looked = false;
      const res = await feedResponse(TOKEN, deps({ findOwner: leader("2099-01-01"), hasVerifiedTotp: async () => ((looked = true), false) }), NOW);
      expect(res.status).toBe(200);
      expect(looked).toBe(false);
    });

    it("staff are outside the two-step rule, as in mfa_satisfied()", async () => {
      const res = await feedResponse(
        TOKEN,
        deps({ findOwner: async () => ({ status: "approved", churchRole: "staff", mfaRequiredFrom: "2026-01-01" }), hasVerifiedTotp: async () => false }),
        NOW,
      );
      expect(res.status).toBe(200);
    });

    it("a failed factor lookup fails closed: 503, no-store", async () => {
      const res = await feedResponse(
        TOKEN,
        deps({ findOwner: leader("2026-01-01"), hasVerifiedTotp: async () => Promise.reject(new Error("auth down")) }),
        NOW,
      );
      expect(res.status).toBe(503);
      expect(res.headers["Cache-Control"]).toBe("no-store");
    });
  });

  it("a missing owner gets 404", async () => {
    const res = await feedResponse(TOKEN, deps({ findOwner: async () => null }), NOW);
    expect(res.status).toBe(404);
  });

  it("staff owner: staff events, proposed prefixed, no leadership events, private cache", async () => {
    const d = deps();
    const res = await feedResponse(`${TOKEN}.ics`, d, NOW);
    expect(res.status).toBe(200);
    expect(res.headers["Cache-Control"]).toBe("private, max-age=900");
    expect(res.headers["Content-Type"]).toBe("text/calendar; charset=utf-8");
    expect(res.body).toContain("SUMMARY:Sunday prayer");
    expect(res.body).toContain("SUMMARY:(Proposed) Picnic");
    expect(res.body).not.toContain("Board prep");
    expect(res.body).toContain("LOCATION:Main church area");
    expect(d.windows).toEqual([feedWindow(NOW)]);
  });

  it("treats a leader with no two-step date as due now: 404 without a verified TOTP factor", async () => {
    const owner = async () => ({ status: "approved" as const, churchRole: "leadership" as const, mfaRequiredFrom: null });
    expect((await feedResponse(TOKEN, deps({ findOwner: owner }), NOW)).status).toBe(404);
    expect((await feedResponse(TOKEN, deps({ findOwner: owner, hasVerifiedTotp: async () => true }), NOW)).status).toBe(200);
  });

  it("uses the owner's CURRENT role: a leader demoted to staff loses leadership events", async () => {
    const lead = await feedResponse(TOKEN, deps({ findOwner: async () => ({ status: "approved", churchRole: "leadership", mfaRequiredFrom: "2999-01-01" }) }), NOW);
    expect(lead.body).toContain("Board prep");
    const demoted = await feedResponse(TOKEN, deps({ findOwner: async () => ({ status: "approved", churchRole: "staff", mfaRequiredFrom: null }) }), NOW);
    expect(demoted.body).not.toContain("Board prep");
  });

  it("applies the feed's ministry filter", async () => {
    const d = deps({ findFeed: async () => ({ profileId: "p1", ministryIds: ["worship"], includeBirthdays: false }) });
    const res = await feedResponse(TOKEN, d, NOW);
    expect(res.body).not.toContain("Sunday prayer");
  });

  it("a database failure is a 503 with no detail", async () => {
    const res = await feedResponse(TOKEN, deps({ loadEvents: async () => { throw new Error("db down"); } }), NOW);
    expect(res.status).toBe(503);
    expect(res.body).not.toContain("db down");
  });
});

describe("feedResponse birthdays", () => {
  // Birth years that must never reach the feed.
  const rows = [
    { id: "p-monique", full_name: "Monique Barrett", preferred_name: "Sis. Monique", birthday_month: 3, birthday_day: 14, birth_year: 1961, status: "approved" },
    { id: "p-andre", full_name: "Andre Lewis", preferred_name: null, birthday_month: 12, birthday_day: 31, birth_year: 1984, status: "approved" },
    { id: "p-gone", full_name: "Suspended Person", preferred_name: null, birthday_month: 3, birthday_day: 20, birth_year: 1979, status: "suspended" },
  ];
  const people = () => toBirthdayPeople(rows);
  const withBirthdays = (over: Partial<FeedDeps> = {}) =>
    deps({ findFeed: async () => ({ profileId: "p1", ministryIds: null, includeBirthdays: true }), loadBirthdays: async () => people(), ...over });

  it("guard: switched off: no birthdays, and none are read", async () => {
    const loadBirthdays = vi.fn(async () => people());
    const res = await feedResponse(TOKEN, deps({ loadBirthdays }), NOW);
    expect(res.status).toBe(200);
    expect(res.body).not.toContain("Birthday");
    expect(loadBirthdays).not.toHaveBeenCalled();
  });

  it("switched on: one all-day event per birthday, month and day only", async () => {
    const res = await feedResponse(TOKEN, withBirthdays(), NOW);
    expect(res.status).toBe(200);
    expect(res.body).toContain(
      "UID:birthday-p-monique-2027@kclcministries.org\r\nDTSTAMP:20270301T120000Z\r\nDTSTART;VALUE=DATE:20270314\r\nDTEND;VALUE=DATE:20270315\r\nSUMMARY:Happy Birthday\\, Sis. Monique\r\n",
    );
    expect(res.body.replace(/\\,/g, ",")).toContain("SUMMARY:Happy Birthday, Sis. Monique");
    expect(res.body).toContain("DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101");
    for (const year of ["1961", "1984", "1979"]) expect(res.body).not.toContain(year);
  });

  it("keeps birthdays under a ministry filter", async () => {
    const res = await feedResponse(TOKEN, withBirthdays({ findFeed: async () => ({ profileId: "p1", ministryIds: ["worship"], includeBirthdays: true }) }), NOW);
    expect(res.body).not.toContain("Sunday prayer");
    expect(res.body).toContain("Sis. Monique");
  });

  it("guard: leaves out a suspended person", async () => {
    const res = await feedResponse(TOKEN, withBirthdays(), NOW);
    expect(res.body).not.toContain("Suspended Person");
  });

  it("guard: an unknown token is a 404 with no birthday read", async () => {
    const loadBirthdays = vi.fn(async () => people());
    const res = await feedResponse(TOKEN, withBirthdays({ findFeed: async () => null, loadBirthdays }), NOW);
    expect(res.status).toBe(404);
    expect(loadBirthdays).not.toHaveBeenCalled();
  });

  it("guard: an owner who isn't approved is a 404 with no birthday read", async () => {
    const loadBirthdays = vi.fn(async () => people());
    const res = await feedResponse(
      TOKEN,
      withBirthdays({ findOwner: async () => ({ status: "suspended", churchRole: "staff", mfaRequiredFrom: null }), loadBirthdays }),
      NOW,
    );
    expect(res.status).toBe(404);
    expect(loadBirthdays).not.toHaveBeenCalled();
  });

  it("a failed birthday read still serves the events, with a log and no birthdays", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await feedResponse(TOKEN, withBirthdays({ loadBirthdays: async () => Promise.reject(new Error("profiles down")) }), NOW);
    expect(res.status).toBe(200);
    expect(res.body).toContain("SUMMARY:Sunday prayer");
    expect(res.body).not.toContain("Birthday");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
