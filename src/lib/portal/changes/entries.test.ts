import { describe, expect, it } from "vitest";
import { CHANGES } from "./entries";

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

  it("puts the online status entry first, linking to Account", () => {
    expect(CHANGES[0].title).toBe("Choose whether you show as online");
    expect(CHANGES[0].href).toBe("/portal/account#online");
    expect(CHANGES[0].asked).toBeUndefined();
  });
});
