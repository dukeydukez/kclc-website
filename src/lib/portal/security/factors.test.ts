import { describe, expect, it } from "vitest";
import { WRONG_CODE, isSixDigitCode, mfaErrorMessage, planTotpSetup } from "./factors";

const factor = (id: string, factor_type: string, status: string) => ({ id, factor_type, status });

describe("planTotpSetup", () => {
  it("finds a verified TOTP factor so setup can send the person to verify", () => {
    const plan = planTotpSetup([factor("a", "totp", "unverified"), factor("b", "totp", "verified")]);
    expect(plan).toEqual({ verifiedId: "b", staleIds: ["a"] });
  });

  it("lists only unverified TOTP factors as stale", () => {
    const plan = planTotpSetup([
      factor("a", "totp", "unverified"),
      factor("p", "phone", "unverified"),
      factor("c", "totp", "unverified"),
    ]);
    expect(plan).toEqual({ verifiedId: null, staleIds: ["a", "c"] });
  });

  it("handles no factors", () => {
    expect(planTotpSetup([])).toEqual({ verifiedId: null, staleIds: [] });
  });
});

describe("mfaErrorMessage", () => {
  it("uses the wrong-code copy for a failed or expired code", () => {
    expect(mfaErrorMessage({ code: "mfa_verification_failed", message: "Invalid TOTP code entered" })).toBe(WRONG_CODE);
    expect(mfaErrorMessage({ code: "mfa_challenge_expired" })).toBe(WRONG_CODE);
    expect(WRONG_CODE).toBe("That code didn't work. Check your app and try again.");
  });

  it("never shows Supabase's own text", () => {
    const message = mfaErrorMessage({ code: "unexpected_failure", message: "db exploded at row 7" });
    expect(message).not.toContain("exploded");
    expect(mfaErrorMessage(new Error("boom"))).not.toContain("boom");
  });
});

describe("isSixDigitCode", () => {
  it("accepts exactly six digits", () => {
    expect(isSixDigitCode("123456")).toBe(true);
    expect(isSixDigitCode("12345")).toBe(false);
    expect(isSixDigitCode("12345a")).toBe(false);
    expect(isSixDigitCode("1234567")).toBe(false);
  });
});
