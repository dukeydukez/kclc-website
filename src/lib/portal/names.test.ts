import { describe, expect, it } from "vitest";
import { firstName, oneLine, shortName, unbreakableName } from "./names";

describe("unbreakableName", () => {
  it("swaps every hyphen for a non-breaking hyphen (U+2011)", () => {
    expect(unbreakableName("Grace Adeyemi-Williamson")).toBe("Grace Adeyemi‑Williamson");
    expect(unbreakableName("Jean-Luc Moreau-Blanc")).toBe("Jean‑Luc Moreau‑Blanc");
  });

  it("leaves names without a hyphen, and blank names, alone", () => {
    expect(unbreakableName("Jordan Clarke")).toBe("Jordan Clarke");
    expect(unbreakableName("")).toBe("");
  });

  it("keeps the spaces, so a name can still wrap between words", () => {
    expect(unbreakableName("Keisha Campbell-Richards")).toContain(" ");
  });
});

describe("firstName", () => {
  it("is the first word of the name", () => {
    expect(firstName("Jordan Clarke")).toBe("Jordan");
    expect(firstName("  Grace   Adeyemi-Williamson ")).toBe("Grace");
  });

  it("skips one leading honorific when another word follows", () => {
    expect(firstName("Pastor Marcus Reid")).toBe("Marcus");
    expect(firstName("Rev. Tamsin Okafor")).toBe("Tamsin");
    expect(firstName("dr Elena Rossiter")).toBe("Elena");
    expect(firstName("Pastor")).toBe("Pastor");
  });

  it("is null for a blank name or a first word ending in a comma", () => {
    expect(firstName("")).toBeNull();
    expect(firstName("   ")).toBeNull();
    expect(firstName("​")).toBeNull();
    expect(firstName("Smith, Keisha")).toBeNull();
  });

  it("reads a name split over lines as one line", () => {
    expect(firstName("Nia\nThompson")).toBe("Nia");
  });
});

describe("oneLine", () => {
  it("folds every kind of line break into one space and trims", () => {
    expect(oneLine("  Youth\r\nNight Out Again\u0085now ")).toBe("Youth Night Out Again now");
  });
});

describe("shortName", () => {
  it("is the first name, the last word’s initial and a full stop", () => {
    expect(shortName("Celine Robinson")).toBe("Celine R.");
    expect(shortName("  Grace   Adeyemi-Williamson ")).toBe("Grace A.");
    expect(shortName("Pastor Marcus Reid")).toBe("Marcus R.");
  });

  it("keeps a one-word name as it is", () => {
    expect(shortName("Celine")).toBe("Celine");
    expect(shortName("Pastor Marcus")).toBe("Marcus");
  });

  it("is “this person” for a blank name, never an odd string", () => {
    expect(shortName("")).toBe("this person");
    expect(shortName("   ")).toBe("this person");
    expect(shortName("\u200b")).toBe("this person");
  });

  it("keeps a name it can’t split (a comma after the first word) whole", () => {
    expect(shortName("Smith, Keisha")).toBe("Smith, Keisha");
  });
});
