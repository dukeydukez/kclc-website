import { describe, expect, it } from "vitest";
import type { DigestData, DigestRecipient } from "./build";
import { digestPageModel, peopleCount } from "./preview";

const week = { weekStart: "2027-03-15", from: new Date("2027-03-15T04:00:00Z"), to: new Date("2027-03-22T04:00:00Z") };
const DATA: DigestData = {
  ...week,
  events: [
    {
      eventId: "e1",
      title: "Leaders' prayer breakfast",
      startsAt: new Date("2027-03-18T11:00:00Z"),
      endsAt: new Date("2027-03-18T12:30:00Z"),
      allDay: false,
      status: "confirmed",
      visibility: "leadership",
      ministryId: null,
      ministryName: null,
    },
  ],
  keyDates: [],
  updates: [],
  threads: [],
  pendingApprovals: 0,
};
const PEOPLE: DigestRecipient[] = [
  { email: "lead@example.org", name: "Lead", leadership: true },
  { email: "staff@example.org", name: "Staff", leadership: false },
  { email: "lead2@example.org", name: "Lead Two", leadership: true },
];
const base = {
  data: DATA,
  people: PEOPLE,
  viewerName: "Keisha Campbell-Richards",
  asStaff: false,
  enabled: true,
  onlyTo: null,
  aal2: true,
  run: null,
  siteUrl: "https://kclcministries.org",
};

describe("digestPageModel", () => {
  it("renders the week as the admin gets it, and as staff with ?as=staff", () => {
    const lead = digestPageModel(base);
    expect(lead.weekLabel).toBe("March 15, 2027");
    expect(lead.email?.subject).toBe("This week at Kingsway: March 15, 2027");
    expect(lead.email?.html).toContain("Hi Keisha Campbell-Richards,");
    expect(lead.email?.html).toContain("Leaders&#39; prayer breakfast");

    // The only event is leadership-only, so staff get nothing this week.
    expect(digestPageModel({ ...base, asStaff: true }).email).toBeNull();
  });

  it("offers the send to the people who'd get an email, and only when the switch is on, the week isn't finished and the admin passed aal2", () => {
    expect(digestPageModel(base).control).toEqual({ kind: "send", count: 2, unfinished: false });
    expect(digestPageModel({ ...base, enabled: false }).control).toEqual({ kind: "off" });
    expect(digestPageModel({ ...base, aal2: false }).control).toEqual({ kind: "needs-aal2" });
    const run = { finished: true, finishedAt: "2027-03-15T11:00:20Z", sent: 2, failed: 0, skipped: 1 };
    expect(digestPageModel({ ...base, run }).control).toEqual({ kind: "done", ...run });
    // An unfinished claim (a run in progress, or one that died) still offers the send; the claim decides.
    // It's flagged, so the page can warn before a second press.
    expect(digestPageModel({ ...base, run: { ...run, finished: false, finishedAt: null } }).control).toEqual({ kind: "send", count: 2, unfinished: true });
  });

  it("test mode names the one address and counts one person", () => {
    const model = digestPageModel({ ...base, onlyTo: "dwayne@example.org" });
    expect(model.testTo).toBe("dwayne@example.org");
    expect(model.control).toEqual({ kind: "send", count: 1, unfinished: false });
  });
});

describe("peopleCount", () => {
  it("says person for one and people otherwise", () => {
    expect(peopleCount(1)).toBe("1 person");
    expect(peopleCount(0)).toBe("0 people");
    expect(peopleCount(12)).toBe("12 people");
  });
});
