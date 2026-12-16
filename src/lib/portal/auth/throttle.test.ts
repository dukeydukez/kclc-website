import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const schema = vi.fn(() => ({ rpc }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/supabase/admin", () => ({
  createPortalAdminClient: () => ({ schema }),
}));

const { allowFormSubmission, allowAuthAttempt } = await import("./throttle");

describe("allowFormSubmission", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org/");
    vi.stubEnv("SUPABASE_SECRET_KEY", "service-secret");
    rpc.mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(["contact", "subscribe"] as const)("asks record_auth_attempt for %s with a hashed IP key", async (action) => {
    expect(await allowFormSubmission(action, "203.0.113.9")).toBe("allowed");
    expect(schema).toHaveBeenCalledWith("portal");
    expect(rpc).toHaveBeenCalledWith("record_auth_attempt", {
      p_action: action,
      p_key_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("203.0.113.9");
  });

  it("keys each IP separately and each action separately", async () => {
    await allowFormSubmission("contact", "203.0.113.9");
    await allowFormSubmission("contact", "203.0.113.9");
    await allowFormSubmission("contact", "198.51.100.7");
    await allowFormSubmission("subscribe", "203.0.113.9");
    const keys = rpc.mock.calls.map(([, args]) => (args as { p_key_hash: string }).p_key_hash);
    expect(keys[0]).toBe(keys[1]);
    expect(new Set(keys).size).toBe(3);
  });

  it("answers limited at the limit", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await allowFormSubmission("contact", "203.0.113.9")).toBe("limited");
  });

  it("answers unavailable (still a refusal) on a database error, a throw, an odd answer, or a missing key", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST301" } });
    expect(await allowFormSubmission("contact", "203.0.113.9")).toBe("unavailable");
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await allowFormSubmission("contact", "203.0.113.9")).toBe("unavailable");
    rpc.mockRejectedValue(new TypeError("fetch failed"));
    expect(await allowFormSubmission("subscribe", "203.0.113.9")).toBe("unavailable");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    rpc.mockReset();
    expect(await allowFormSubmission("contact", "203.0.113.9")).toBe("unavailable");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keys signin_ip on the IP alone, apart from the IP + email sign-in key", async () => {
    await allowAuthAttempt("signin_ip", "203.0.113.9");
    await allowAuthAttempt("signin", "203.0.113.9", "m@example.com");
    const [ipOnly, perEmail] = rpc.mock.calls.map(([, args]) => args as { p_action: string; p_key_hash: string });
    expect(ipOnly.p_action).toBe("signin_ip");
    expect(ipOnly.p_key_hash).not.toBe(perEmail.p_key_hash);
  });
});
