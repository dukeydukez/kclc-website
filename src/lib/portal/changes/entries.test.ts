import { describe, expect, it } from "vitest";
import { PLANS_OPEN_TO_STAFF } from "@/lib/portal/plans/release";
import { CHANGES, PLANS_CHANGE, PLANS_PROGRESS_CHANGE, RELEASED, changesFor } from "./entries";

describe.each([false, true])("changesFor(plansOpen: %s)", (plansOpen) => {
  const list = changesFor(plansOpen);

  it("gives every entry a parseable time with an explicit offset, none in the future", () => {
    const now = Date.now();
    for (const c of list) {
      expect(c.at).toMatch(/[+-]\d\d:\d\d$|Z$/);
      expect(new Date(c.at).getTime()).toBeLessThanOrEqual(now);
    }
  });

  it("has unique titles and no em dashes", () => {
    expect(new Set(list.map((c) => c.title)).size).toBe(list.length);
    for (const c of list) expect(`${c.title} ${c.body}`).not.toContain("—");
  });
});

describe("RELEASED", () => {
  // The sort check runs on the live entries only: the plans entry's `at` is a
  // placeholder until switch-over, so later entries may already be newer.
  it("is sorted newest first, ties keeping table order", () => {
    const times = RELEASED.map((c) => new Date(c.at).getTime());
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeLessThanOrEqual(times[i - 1]);
  });

  it("is the whole list while plans aren't open, and takes the plans entry in by date once they are", () => {
    expect(changesFor(false)).toEqual(RELEASED);
    const open = changesFor(true);
    expect(open).toHaveLength(RELEASED.length + 2);
    expect(open).toContainEqual(PLANS_CHANGE);
    expect(open).toContainEqual(PLANS_PROGRESS_CHANGE);
    const times = open.map((c) => new Date(c.at).getTime());
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeLessThanOrEqual(times[i - 1]);
  });
});

describe("the 2027 plan entry (Ruling 39)", () => {
  it("is written verbatim", () => {
    expect(PLANS_CHANGE).toEqual({
      at: expect.any(String),
      title: "Write your 2027 plan in the portal",
      body: "Ministry teams can now write their 2027 plan right in the portal, section by section, and see comments from Operations and the pastor. Initial plans are due January 11, 2027.",
      href: "/portal/plans",
    });
  });

  it("isn't listed while plans aren't open to staff", () => {
    expect(changesFor(false).map((c) => c.title)).not.toContain(PLANS_CHANGE.title);
    expect(changesFor(false).map((c) => c.title)).not.toContain(PLANS_PROGRESS_CHANGE.title);
  });

  it("CHANGES follows PLANS_OPEN_TO_STAFF, which Dwayne turned on December 15, 2026", () => {
    expect(PLANS_OPEN_TO_STAFF).toBe(true);
    expect(CHANGES).toEqual(changesFor(PLANS_OPEN_TO_STAFF));
  });
});

describe("CHANGES", () => {
  it("gives every entry a parseable time with an explicit offset", () => {
    for (const c of CHANGES) {
      expect(c.at).toMatch(/[+-]\d\d:\d\d$|Z$/);
      expect(Number.isNaN(new Date(c.at).getTime())).toBe(false);
    }
  });

  it("has no future-dated entries", () => {
    const now = Date.now();
    for (const c of CHANGES) expect(new Date(c.at).getTime()).toBeLessThanOrEqual(now);
  });

  it("is sorted newest first, ties keeping table order", () => {
    const times = CHANGES.map((c) => new Date(c.at).getTime());
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeLessThanOrEqual(times[i - 1]);
  });

  it("has unique titles", () => {
    const titles = CHANGES.map((c) => c.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("uses no em dashes", () => {
    for (const c of CHANGES) {
      expect(c.title).not.toContain("—");
      expect(c.body).not.toContain("—");
    }
  });

  it("links only inside the portal", () => {
    for (const c of CHANGES) if (c.href !== undefined) expect(c.href.startsWith("/portal/") || c.href === "/portal").toBe(true);
  });

  it("carries no requestedBy", () => {
    for (const c of CHANGES) expect(Object.keys(c)).not.toContain("requestedBy");
  });

  it("names the two entries that used to be labels as benefits", () => {
    const titles = CHANGES.map((c) => c.title);
    expect(titles).toContain("A Beta badge beside the portal name");
    expect(titles).toContain("Follow Kingsway from the sidebar");
    expect(titles).not.toContain("Beta badge");
    expect(titles).not.toContain("Follow Kingsway links");
  });

  it("dates each entry by the first staff-visible commit on main", () => {
    const at = Object.fromEntries(CHANGES.map((c) => [c.title, c.at]));
    expect(at["Profile pictures"]).toBe("2026-12-14T08:51:00-05:00");
    expect(at["Follow Kingsway from the sidebar"]).toBe("2026-12-14T10:50:00-05:00");
    expect(at["React to forum posts"]).toBe("2026-12-14T17:39:00-05:00");
  });

  it("marks exactly three entries as asked, with no names or credit text", () => {
    const asked = CHANGES.filter((c) => c.asked).map((c) => c.title).sort();
    expect(asked).toEqual(["Super admins can tidy forum posts", "Web addresses in forum posts are clickable", "One page for every portal change"].sort());
    for (const c of CHANGES) if (c.asked !== undefined) expect(c.asked).toBe(true);
  });

  it("lists the What’s new page entry without a link", () => {
    const entry = CHANGES.find((c) => c.title === "One page for every portal change");
    expect(entry).toBeDefined();
    expect(entry?.href).toBeUndefined();
  });

  it("leads with phone alerts, then plan progress, Add to calendar and the clock, then the plans entry, then online status", () => {
    expect(CHANGES.map((c) => c.title).slice(0, 6)).toEqual([
      "Get alerts on your phone",
      "See how far each plan has come",
      "Add an event to your own calendar",
      "See the time at a glance",
      "Write your 2027 plan in the portal",
      "Choose whether you show as online",
    ]);
    expect(CHANGES[0].href).toBe("/portal/account");
    expect(CHANGES[1].href).toBe("/portal/plans");
    expect(CHANGES[2].href).toBe("/portal/calendar");
    expect(CHANGES[3].href).toBeUndefined();
    expect(CHANGES[5].href).toBe("/portal/account#online");
  });
});
