import { describe, expect, it } from "vitest";
import { SETUP_INTRO } from "./setup-copy";

describe("SETUP_INTRO", () => {
  it("binds the last two words so out. never stands alone", () => {
    expect(SETUP_INTRO.endsWith("gets\u00a0out.")).toBe(true);
    expect(SETUP_INTRO.replace("\u00a0", " ")).toContain("password ever gets out.");
  });
});
