import { describe, expect, it } from "vitest";
import { contactSchema } from "./schema";

const base = { name: "Odette Fraser", email: "odette@example.com", message: "Hi." };

describe("contactSchema newsletter opt-in", () => {
  it("defaults to false when the box isn't sent", () => {
    expect(contactSchema.parse(base).newsletter).toBe(false);
  });

  it.each([
    [true, true],
    [false, false],
    ["true", true],
    ["on", true],
    ["false", false],
  ])("reads %j as %j", (value, expected) => {
    expect(contactSchema.parse({ ...base, newsletter: value }).newsletter).toBe(expected);
  });

  it.each(["yes", "1", 1, {}])("rejects %j", (value) => {
    expect(contactSchema.safeParse({ ...base, newsletter: value }).success).toBe(false);
  });
});

describe("contactSchema name (used in the email subject)", () => {
  it.each(["Eve\r\nBcc: x@example.com", "Eve\nBcc: x@example.com", "Eve\rX", "Eve X", "Eve\u0000"])(
    "refuses a line break or control character: %j",
    (name) => {
      expect(contactSchema.safeParse({ ...base, name }).success).toBe(false);
    },
  );

  it("keeps ordinary names, accents and apostrophes", () => {
    expect(contactSchema.parse({ ...base, name: "Zoë O’Neil-Brown" }).name).toBe("Zoë O’Neil-Brown");
  });
});
