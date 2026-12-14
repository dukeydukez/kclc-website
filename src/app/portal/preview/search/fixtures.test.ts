import { describe, expect, it, vi } from "vitest";
import { PER_SECTION } from "@/lib/portal/search/load";
import { previewGroups } from "./fixtures";

vi.mock("server-only", () => ({}));

describe("search preview fixtures", () => {
  it("fills all three groups and overflows the forum", () => {
    const g = previewGroups("results");
    expect(g.updates.hits.length).toBeGreaterThan(0);
    expect(g.calendar.hits.length).toBeGreaterThan(0);
    expect(g.forum.hits).toHaveLength(PER_SECTION);
    expect(g.forum.more).toBe(true);
    expect(g.updates.more).toBe(false);
  });

  it("returns nothing for the no-match state", () => {
    const g = previewGroups("none");
    expect([g.updates, g.calendar, g.forum].every((x) => x.hits.length === 0 && !x.more)).toBe(true);
  });
});
