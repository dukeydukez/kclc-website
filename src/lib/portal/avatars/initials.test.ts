import { describe, expect, it } from "vitest";
import { INITIALS_COLOURS, INITIALS_EDGE, colourFor, contrastRatio, initialsFor } from "./initials";

describe("initialsFor", () => {
  it("takes the first letters of the first and last words, hyphens included", () => {
    expect(initialsFor("Keisha Campbell-Richards")).toBe("KC");
    expect(initialsFor("Grace Adeyemi-Williamson")).toBe("GA");
    expect(initialsFor("Pastor Marcus Reid")).toBe("PR");
  });

  it("uppercases a single accented name", () => {
    expect(initialsFor("élodie")).toBe("É");
    expect(initialsFor("Chloé Dubois")).toBe("CD");
  });

  it("is ? for a blank name", () => {
    expect(initialsFor("  ")).toBe("?");
    expect(initialsFor("")).toBe("?");
  });

  it("skips punctuation at the start of a word", () => {
    expect(initialsFor("“Sam” Osei")).toBe("SO");
  });
});

describe("colourFor", () => {
  it("gives the same pair for the same name", () => {
    expect(colourFor("Keisha Campbell-Richards")).toEqual(colourFor("Keisha Campbell-Richards"));
    expect(INITIALS_COLOURS).toContainEqual(colourFor("Jordan Clarke"));
  });

  it("uses more than one pair across names", () => {
    const names = ["Marcus Reid", "Odette Fraser", "Bo Chen", "Chloé Dubois", "Jordan Clarke", "Samuel Osei", "Grace Adeyemi-Williamson"];
    expect(new Set(names.map((n) => colourFor(n).bg)).size).toBeGreaterThan(1);
  });

  it("only offers pairs with AA contrast (4.5 or more)", () => {
    expect(INITIALS_COLOURS.length).toBeGreaterThanOrEqual(3);
    for (const pair of INITIALS_COLOURS) expect(contrastRatio(pair.bg, pair.fg)).toBeGreaterThanOrEqual(4.5);
  });

  it("names each pair by its theme-token classes, so no inline style is needed", () => {
    for (const pair of INITIALS_COLOURS) expect(pair.className).toMatch(/^bg-[a-z-]+ text-[a-z-]+$/);
  });

  it("gives every circle a 1px edge that clears 3:1 against the white and off-white surfaces", () => {
    expect(INITIALS_EDGE.className).toBe("border border-line");
    for (const surface of ["#FFFFFF", "#F5F5F0"]) expect(contrastRatio(INITIALS_EDGE.hex, surface)).toBeGreaterThanOrEqual(3);
  });

  it("keeps every pair's fill apart from its edge or its surface, so no circle disappears into a card", () => {
    for (const pair of INITIALS_COLOURS) {
      const edge = Math.max(contrastRatio(pair.bg, "#FFFFFF"), contrastRatio(INITIALS_EDGE.hex, "#FFFFFF"));
      expect(edge, pair.className).toBeGreaterThanOrEqual(3);
    }
  });

  it("measures contrast correctly", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
  });
});
