import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { isWordDraftAuthorized } from "./auth";

const SECRET = "w".repeat(40);
const CRON = "c".repeat(40);
const req = (authorization?: string) =>
  new Request("https://example.org/api/portal/word-drafts", {
    headers: authorization ? { authorization } : {},
  });

describe("isWordDraftAuthorized", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts only Bearer <WORD_DRAFT_SECRET>", () => {
    vi.stubEnv("WORD_DRAFT_SECRET", SECRET);
    expect(isWordDraftAuthorized(req(`Bearer ${SECRET}`))).toBe(true);
    expect(isWordDraftAuthorized(req(`Bearer ${SECRET}x`))).toBe(false);
    expect(isWordDraftAuthorized(req(SECRET))).toBe(false);
  });

  it("rejects the CRON secret and a missing header", () => {
    vi.stubEnv("WORD_DRAFT_SECRET", SECRET);
    vi.stubEnv("CRON_SECRET", CRON);
    expect(isWordDraftAuthorized(req(`Bearer ${CRON}`))).toBe(false);
    expect(isWordDraftAuthorized(req())).toBe(false);
  });

  it("is false when the secret is unset or too short", () => {
    vi.stubEnv("WORD_DRAFT_SECRET", "");
    expect(isWordDraftAuthorized(req("Bearer "))).toBe(false);
    vi.stubEnv("WORD_DRAFT_SECRET", "s".repeat(31));
    expect(isWordDraftAuthorized(req(`Bearer ${"s".repeat(31)}`))).toBe(false);
  });

  it("fails when WORD_DRAFT_SECRET equals CRON_SECRET, so one value never opens both doors", () => {
    vi.stubEnv("WORD_DRAFT_SECRET", SECRET);
    vi.stubEnv("CRON_SECRET", ` ${SECRET} `);
    expect(isWordDraftAuthorized(req(`Bearer ${SECRET}`))).toBe(false);
  });

  it("accepts exactly 32 characters, rejects lowercase bearer and a very long header", () => {
    const exact = "e".repeat(32);
    vi.stubEnv("WORD_DRAFT_SECRET", exact);
    expect(isWordDraftAuthorized(req(`Bearer ${exact}`))).toBe(true);
    expect(isWordDraftAuthorized(req(`bearer ${exact}`))).toBe(false);
    expect(isWordDraftAuthorized(req(`Bearer ${"e".repeat(100_000)}`))).toBe(false);
  });
});
