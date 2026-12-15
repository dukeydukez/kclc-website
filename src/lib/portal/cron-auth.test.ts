import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { bearerMatches, isCronAuthorized } from "./cron-auth";

const SECRET = "k".repeat(40);
const req = (authorization?: string) =>
  new Request("https://example.org/api/portal/digest", { headers: authorization ? { authorization } : {} });

describe("cron auth", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("bearerMatches: match, mismatch, null secret, missing header", () => {
    expect(bearerMatches(req(`Bearer ${SECRET}`), SECRET)).toBe(true);
    expect(bearerMatches(req(`Bearer ${SECRET}x`), SECRET)).toBe(false);
    expect(bearerMatches(req(`Bearer ${SECRET}`), null)).toBe(false);
    expect(bearerMatches(req(), SECRET)).toBe(false);
  });

  it("isCronAuthorized reads CRON_SECRET", () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    expect(isCronAuthorized(req(`Bearer ${SECRET}`))).toBe(true);
    expect(isCronAuthorized(req(`Bearer nope`))).toBe(false);
    expect(isCronAuthorized(req())).toBe(false);
    vi.stubEnv("CRON_SECRET", "");
    expect(isCronAuthorized(req(`Bearer ${SECRET}`))).toBe(false);
  });
});
