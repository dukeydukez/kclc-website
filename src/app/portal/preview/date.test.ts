import { describe, expect, it } from "vitest";
import { previewDate } from "./date";

describe("previewDate", () => {
  it("reads ?date=2027-03-15 as noon that day in Toronto", () => {
    expect(previewDate("2027-03-15")?.toISOString()).toBe("2027-03-15T17:00:00.000Z");
  });

  it("ignores anything that isn't one YYYY-MM-DD date", () => {
    expect(previewDate(undefined)).toBeUndefined();
    expect(previewDate("2027-3-15")).toBeUndefined();
    expect(previewDate(["2027-03-15"])).toBeUndefined();
    expect(previewDate("2027-13-45")).toBeUndefined();
  });
});
