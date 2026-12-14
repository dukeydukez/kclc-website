import { describe, expect, it } from "vitest";
import { fieldErrorsOf, parseMinistries, signUpSchema } from "./schema";

const valid = {
  fullName: "Odette Fraser",
  email: "odette@example.com",
  phone: "",
  roleTitle: "",
  ministries: "",
  password: "a-long-pass",
  turnstileToken: "",
};

describe("signUpSchema", () => {
  it("rejects a 9-char password and accepts 10", () => {
    const short = signUpSchema.safeParse({ ...valid, password: "123456789" });
    expect(short.success).toBe(false);
    if (!short.success) expect(fieldErrorsOf(short.error).password).toBeTruthy();

    expect(signUpSchema.safeParse({ ...valid, password: "1234567890" }).success).toBe(true);
  });

  it("rejects a phone with letters", () => {
    const bad = signUpSchema.safeParse({ ...valid, phone: "416-555-CALL" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(fieldErrorsOf(bad.error).phone).toBeTruthy();

    const good = signUpSchema.safeParse({ ...valid, phone: "+1 (416) 555-0100" });
    expect(good.success).toBe(true);
    if (good.success) expect(good.data.phone).toBe("416-555-0100");
  });

  it("accepts dashes, spaces and brackets, stores one format, and never says digits only", () => {
    const spaced = signUpSchema.safeParse({ ...valid, phone: "(416) 555 0100" });
    expect(spaced.success && spaced.data.phone).toBe("416-555-0100");
    const bad = signUpSchema.safeParse({ ...valid, phone: "555-0100" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(fieldErrorsOf(bad.error).phone).not.toMatch(/digits only/);
  });

  it("trims and caps fields", () => {
    const ok = signUpSchema.safeParse({
      ...valid,
      fullName: "  Odette Fraser  ",
      email: "  Odette@Example.com ",
      roleTitle: "  Youth Pastor ",
      ministries: " Youth, Media ",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.fullName).toBe("Odette Fraser");
      expect(ok.data.email).toBe("odette@example.com");
      expect(ok.data.roleTitle).toBe("Youth Pastor");
      expect(ok.data.ministries).toBe("Youth, Media");
      expect(ok.data.phone).toBeUndefined();
    }

    expect(signUpSchema.safeParse({ ...valid, fullName: "x".repeat(81) }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, fullName: " A " }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, roleTitle: "x".repeat(81) }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, ministries: "x".repeat(301) }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, password: "x".repeat(129) }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, phone: "1".repeat(21) }).success).toBe(false);
  });
});

describe("parseMinistries", () => {
  it("splits on commas and new lines and drops blanks", () => {
    expect(parseMinistries("Youth, Media\nWorship,, ")).toEqual(["Youth", "Media", "Worship"]);
    expect(parseMinistries(undefined)).toEqual([]);
  });
});
