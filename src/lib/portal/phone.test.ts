import { describe, expect, it } from "vitest";
import { PHONE_MESSAGE, normalizePhone } from "./phone";

describe("normalizePhone", () => {
  it.each([
    ["416-555-0100", "416-555-0100"],
    ["(416) 555-0100", "416-555-0100"],
    ["416 555 0100", "416-555-0100"],
    ["416.555.0100", "416-555-0100"],
    ["4165550100", "416-555-0100"],
    ["+1 (416) 555-0100", "416-555-0100"],
    ["1-416-555-0100", "416-555-0100"],
    ["+44 20 7946 0958", "+442079460958"],
  ])("accepts %s as %s", (raw, out) => {
    expect(normalizePhone(raw)).toBe(out);
  });

  it.each(["416-555-CALL", "555-0100", "call me", "1".repeat(16), "++4165550100", "416-555-0100 ext 2", ""])(
    "refuses %s",
    (raw) => {
      expect(normalizePhone(raw)).toBeNull();
    },
  );

  it("says what's accepted without claiming digits only", () => {
    expect(PHONE_MESSAGE).not.toMatch(/digits only/);
    expect(PHONE_MESSAGE).toContain("416-555-0100");
  });
});
