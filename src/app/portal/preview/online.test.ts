import { describe, expect, it } from "vitest";
import { previewOnline } from "./online";

describe("previewOnline", () => {
  it("is null without ?online, so nothing online shows", () => {
    expect(previewOnline(undefined)).toBeNull();
    expect(previewOnline("")).toBeNull();
  });

  it("splits a comma list into a set, ignoring blanks and spaces", () => {
    expect(previewOnline("p-marcus, p-bo,,")).toEqual(new Set(["p-marcus", "p-bo"]));
  });

  it("takes the first value when the param repeats", () => {
    expect(previewOnline(["a", "b"])).toEqual(new Set(["a"]));
  });
});
