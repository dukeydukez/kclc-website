import { describe, expect, it } from "vitest";
import { PASS_LIFETIME_MS, isValidUploadPass, issueUploadPass, passExpiry } from "./upload-pass";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;
const IP = "203.0.113.7";

describe("upload pass", () => {
  it("accepts a pass it issued, until it expires", () => {
    const pass = issueUploadPass(SECRET, IP, NOW);
    expect(isValidUploadPass(pass, SECRET, IP, NOW + 1000)).toBe(true);
    expect(isValidUploadPass(pass, SECRET, IP, NOW + PASS_LIFETIME_MS - 1)).toBe(true);
    expect(isValidUploadPass(pass, SECRET, IP, NOW + PASS_LIFETIME_MS + 1)).toBe(false);
  });

  it("rejects a pass signed with another secret", () => {
    expect(isValidUploadPass(issueUploadPass("other", IP, NOW), SECRET, IP, NOW)).toBe(false);
  });

  it("rejects a pass whose expiry was pushed out", () => {
    const [, sig] = issueUploadPass(SECRET, IP, NOW).split(".");
    expect(isValidUploadPass(`${NOW + 10 * PASS_LIFETIME_MS}.${sig}`, SECRET, IP, NOW)).toBe(false);
  });

  it("rejects missing and malformed passes", () => {
    for (const bad of [null, "", "abc", "123", "123.", ".abc", "x.y.z", "12.zz"]) {
      expect(isValidUploadPass(bad, SECRET, IP, NOW)).toBe(false);
    }
  });

  it("rejects a pass valid for longer than a pass can live", () => {
    // Even correctly signed, an expiry far in the future means the secret leaked or the clock is wrong.
    const far = issueUploadPass(SECRET, IP, NOW + 10 * PASS_LIFETIME_MS);
    expect(isValidUploadPass(far, SECRET, IP, NOW)).toBe(false);
  });

  it("rejects a pass used from another connection", () => {
    expect(isValidUploadPass(issueUploadPass(SECRET, IP, NOW), SECRET, "198.51.100.9", NOW)).toBe(false);
  });

  it("reads the expiry for the browser to refresh in time", () => {
    expect(passExpiry(issueUploadPass(SECRET, IP, NOW))).toBe(NOW + PASS_LIFETIME_MS);
    expect(passExpiry("junk")).toBe(0);
  });
});
