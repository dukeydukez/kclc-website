import { describe, expect, it } from "vitest";
import { PASS_LIFETIME_MS, isValidUploadPass, issueUploadPass, passExpiry } from "./upload-pass";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;

describe("upload pass", () => {
  it("accepts a pass it issued, until it expires", () => {
    const pass = issueUploadPass(SECRET, NOW);
    expect(isValidUploadPass(pass, SECRET, NOW + 1000)).toBe(true);
    expect(isValidUploadPass(pass, SECRET, NOW + PASS_LIFETIME_MS - 1)).toBe(true);
    expect(isValidUploadPass(pass, SECRET, NOW + PASS_LIFETIME_MS + 1)).toBe(false);
  });

  it("rejects a pass signed with another secret", () => {
    expect(isValidUploadPass(issueUploadPass("other", NOW), SECRET, NOW)).toBe(false);
  });

  it("rejects a pass whose expiry was pushed out", () => {
    const [, sig] = issueUploadPass(SECRET, NOW).split(".");
    expect(isValidUploadPass(`${NOW + 10 * PASS_LIFETIME_MS}.${sig}`, SECRET, NOW)).toBe(false);
  });

  it("rejects missing and malformed passes", () => {
    for (const bad of [null, "", "abc", "123", "123.", ".abc", "x.y.z", "12.zz"]) {
      expect(isValidUploadPass(bad, SECRET, NOW)).toBe(false);
    }
  });

  it("rejects a pass valid for longer than a pass can live", () => {
    // Even correctly signed, an expiry far in the future means the secret leaked or the clock is wrong.
    const far = issueUploadPass(SECRET, NOW + 10 * PASS_LIFETIME_MS);
    expect(isValidUploadPass(far, SECRET, NOW)).toBe(false);
  });

  it("reads the expiry for the browser to refresh in time", () => {
    expect(passExpiry(issueUploadPass(SECRET, NOW))).toBe(NOW + PASS_LIFETIME_MS);
    expect(passExpiry("junk")).toBe(0);
  });
});
