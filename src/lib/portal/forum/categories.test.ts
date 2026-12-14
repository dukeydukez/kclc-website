import { describe, expect, it } from "vitest";
import { FORUM_CATEGORIES, PRAYER_GUIDANCE, categoryBySlug } from "./categories";

describe("forum categories", () => {
  it("categories are exactly General, Prayer & Needs, Ideas, Upcoming, Help & Questions in order", () => {
    expect(FORUM_CATEGORIES.map((c) => c.label)).toEqual(["General", "Prayer & Needs", "Ideas", "Upcoming", "Help & Questions"]);
    expect(FORUM_CATEGORIES.map((c) => c.slug)).toEqual(["general", "prayer-and-needs", "ideas", "upcoming", "help-and-questions"]);
    expect(FORUM_CATEGORIES.map((c) => c.key)).toEqual(["general", "prayer", "ideas", "upcoming", "help"]);
  });

  it("only Prayer & Needs carries the guidance line, and it has no em dash", () => {
    expect(PRAYER_GUIDANCE).toBe("Please don’t post anyone’s private details without their permission.");
    expect(PRAYER_GUIDANCE).not.toContain("—");
    expect(FORUM_CATEGORIES.filter((c) => c.guidance !== null).map((c) => [c.key, c.guidance])).toEqual([["prayer", PRAYER_GUIDANCE]]);
  });

  it("categoryBySlug finds each slug and nothing else", () => {
    expect(categoryBySlug("prayer-and-needs")).toBe("prayer");
    expect(categoryBySlug("help-and-questions")).toBe("help");
    expect(categoryBySlug("prayer")).toBeNull();
    expect(categoryBySlug("")).toBeNull();
    expect(categoryBySlug("General")).toBeNull();
  });
});
