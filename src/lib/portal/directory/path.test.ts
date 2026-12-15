import { describe, expect, it } from "vitest";
import { directoryPath } from "./path";

describe("directoryPath", () => {
  it("keeps the Online now filter through a sign-in redirect", () => {
    expect(directoryPath("1")).toBe("/portal/directory?online=1");
  });
  it("is the bare Directory for anything else", () => {
    expect(directoryPath(undefined)).toBe("/portal/directory");
    expect(directoryPath("0")).toBe("/portal/directory");
    expect(directoryPath(["1", "1"])).toBe("/portal/directory");
  });
});
