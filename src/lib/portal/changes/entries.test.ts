import { describe, expect, it } from "vitest";
import { CHANGES } from "./entries";

describe("CHANGES", () => {
  it("gives every entry a parseable time with an explicit offset", () => {
    for (const c of CHANGES) {
      expect(c.at).toMatch(/[+-]\d\d:\d\d$|Z$/);
      expect(Number.isNaN(new Date(c.at).getTime())).toBe(false);
    }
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
});
