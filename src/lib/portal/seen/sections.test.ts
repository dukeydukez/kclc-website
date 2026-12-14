import { describe, expect, it } from "vitest";
import { DAY_MS } from "../calendar/zone";
import { type WhatsNewItem, hrefFor, mergeWhatsNew, seenSince } from "./sections";

const NOW = new Date("2027-01-04T15:00:00Z");

function item(section: WhatsNewItem["section"], n: number): WhatsNewItem {
  return { section, id: `${section}-${n}`, title: `t${n}`, createdAt: new Date(NOW.getTime() - n * 60_000), href: "/x" };
}

describe("seenSince", () => {
  it("falls back to 14 days for a missing section", () => {
    const out = seenSince([{ section: "forum", seen_at: "2027-01-03T10:00:00Z" }], NOW);
    expect(out.forum).toEqual(new Date("2027-01-03T10:00:00Z"));
    expect(out.updates).toEqual(new Date(NOW.getTime() - 14 * DAY_MS));
    expect(out.calendar).toEqual(new Date(NOW.getTime() - 14 * DAY_MS));
  });

  it("looks back 14 days for changes with no row, and uses the row when there is one", () => {
    expect(seenSince([], NOW).changes).toEqual(new Date(NOW.getTime() - 14 * DAY_MS));
    const out = seenSince([{ section: "changes", seen_at: "2027-01-02T08:00:00Z" }], NOW);
    expect(out.changes).toEqual(new Date("2027-01-02T08:00:00Z"));
  });
});

describe("mergeWhatsNew", () => {
  it("orders across sections newest first and counts the rest", () => {
    const lists = [
      [item("updates", 1), item("updates", 4), item("updates", 7), item("updates", 10)],
      [item("calendar", 2), item("calendar", 5), item("calendar", 8), item("calendar", 11)],
      [item("forum", 3), item("forum", 6), item("forum", 9), item("forum", 12)],
    ];
    const { items, more, moreBySection } = mergeWhatsNew(lists, 8);
    expect(items).toHaveLength(8);
    expect(more).toBe(4);
    expect(moreBySection).toEqual({ updates: 1, calendar: 1, forum: 2 });
    expect(items.map((i) => i.id)).toEqual([
      "updates-1", "calendar-2", "forum-3", "updates-4", "calendar-5", "forum-6", "updates-7", "calendar-8",
    ]);
  });

  it("reports no extras when everything fits", () => {
    expect(mergeWhatsNew([[item("forum", 1)], []]).more).toBe(0);
  });
});

describe("hrefFor", () => {
  it("builds each section's link", () => {
    expect(hrefFor("updates", "p1")).toBe("/portal/updates#post-p1");
    expect(hrefFor("calendar", "e1")).toBe("/portal/calendar/e1");
    expect(hrefFor("forum", "t1")).toBe("/portal/forum/t1");
  });
});
