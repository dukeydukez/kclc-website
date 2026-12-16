import { describe, expect, it } from "vitest";
import { INVISIBLE, PREFERRED_NAME_MAX, detailsInputFromForm, detailsSchemaFor } from "./schema";

const schema = detailsSchemaFor(2026);
const yes = (over: Record<string, unknown> = {}) => ({
  preferredName: "",
  birthday: { share: true, month: 3, day: 4, ...over },
});

describe("detailsSchemaFor", () => {
  it("accepts not sharing, with a blank name", () => {
    const r = schema.safeParse({ preferredName: "", birthday: { share: false } });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.preferredName).toBeNull();
  });

  it("accepts a month and day, with or without a year", () => {
    expect(schema.safeParse(yes()).success).toBe(true);
    expect(schema.safeParse(yes({ year: 1980 })).success).toBe(true);
    expect(schema.safeParse(yes({ year: null })).success).toBe(true);
    expect(schema.safeParse(yes({ month: 2, day: 29, year: 2024 })).success).toBe(true);
  });

  it("refuses dates that are not real", () => {
    expect(schema.safeParse(yes({ month: 2, day: 30 })).success).toBe(false);
    expect(schema.safeParse(yes({ month: 2, day: 29, year: 2023 })).success).toBe(false);
    expect(schema.safeParse(yes({ month: 13 })).success).toBe(false);
    expect(schema.safeParse(yes({ day: 1.5 })).success).toBe(false);
  });

  it("refuses years outside 1900 to the current year", () => {
    expect(schema.safeParse(yes({ year: 1899 })).success).toBe(false);
    expect(schema.safeParse(yes({ year: 1900 })).success).toBe(true);
    expect(schema.safeParse(yes({ year: 2026 })).success).toBe(true);
    expect(schema.safeParse(yes({ year: 2027 })).success).toBe(false);
  });

  it("accepts a normal preferred name and trims it", () => {
    const r = schema.safeParse({ ...yes(), preferredName: "  Sis. Monique " });
    expect(r.success && r.data.preferredName).toBe("Sis. Monique");
  });

  it("refuses 61 characters but accepts 60", () => {
    expect(PREFERRED_NAME_MAX).toBe(60);
    expect(schema.safeParse({ ...yes(), preferredName: "a".repeat(60) }).success).toBe(true);
    expect(schema.safeParse({ ...yes(), preferredName: "a".repeat(61) }).success).toBe(false);
  });

  it("refuses control and bidi characters", () => {
    expect(schema.safeParse({ ...yes(), preferredName: "Mo\u0007" }).success).toBe(false);
    expect(schema.safeParse({ ...yes(), preferredName: "Mo\u202Enique" }).success).toBe(false);
    expect(schema.safeParse({ ...yes(), preferredName: "Mo\u200Bnique" }).success).toBe(false);
    expect(INVISIBLE.test("plain")).toBe(false);
  });

  it("refuses C1 controls and the Unicode line and paragraph separators", () => {
    for (const name of ["Mo\u0080nique", "Mo\u0085nique", "Mo\u009Fnique", "Mo\u2028nique", "Mo\u2029nique"]) {
      expect(schema.safeParse({ ...yes(), preferredName: name }).success).toBe(false);
    }
  });

  it("guard: accepts accented names and stores a name of only no-break spaces as none", () => {
    const zoe = schema.safeParse({ ...yes(), preferredName: "Zo\u00EB" });
    expect(zoe.success && zoe.data.preferredName).toBe("Zo\u00EB");
    const blank = schema.safeParse({ ...yes(), preferredName: "\u00A0\u00A0\u3000" });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.preferredName).toBeNull();
  });
});

describe("detailsInputFromForm", () => {
  const form = (entries: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(entries)) f.set(k, v);
    return f;
  };

  it("reads a shared birthday", () => {
    const input = detailsInputFromForm(form({ preferredName: "Mo", share: "yes", month: "3", day: "4", year: "1980" }));
    expect(schema.safeParse(input).success).toBe(true);
    expect(input).toEqual({ preferredName: "Mo", birthday: { share: true, month: 3, day: 4, year: 1980 } });
  });

  it("treats a blank year as none", () => {
    const input = detailsInputFromForm(form({ preferredName: "", share: "yes", month: "3", day: "4", year: "" }));
    expect(input).toEqual({ preferredName: "", birthday: { share: true, month: 3, day: 4, year: null } });
  });

  it("reads not sharing", () => {
    const input = detailsInputFromForm(form({ preferredName: "", share: "no" }));
    expect(input).toEqual({ preferredName: "", birthday: { share: false } });
    expect(schema.safeParse(input).success).toBe(true);
  });

  it("fails validation when the share choice is missing or the month is blank", () => {
    expect(schema.safeParse(detailsInputFromForm(form({ preferredName: "" }))).success).toBe(false);
    expect(schema.safeParse(detailsInputFromForm(form({ share: "yes", month: "", day: "4" }))).success).toBe(false);
    expect(schema.safeParse(detailsInputFromForm(form({ share: "yes", month: "abc", day: "4" }))).success).toBe(false);
  });
});

describe("INVISIBLE", () => {
  it("guard: is written with escapes, so the source file stays plain ASCII", () => {
    expect(INVISIBLE.source).toMatch(/\\u202a/i);
  });
});
