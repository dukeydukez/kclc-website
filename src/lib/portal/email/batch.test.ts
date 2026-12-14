import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const batchSend = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    batch = { send: batchSend };
  },
}));

const { BATCH_SIZE, chunk, sendPortalBatch } = await import("./batch");

const messages = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ to: `p${i}@example.com`, subject: "S", html: "<p>H</p>", text: "H" }));

describe("chunk", () => {
  it("splits 120 into 50, 50 and 20 without changing the input", () => {
    const input = Array.from({ length: 120 }, (_, i) => i);
    expect(chunk(input, 50).map((c) => c.length)).toEqual([50, 50, 20]);
    expect(input).toHaveLength(120);
    expect(chunk([], 50)).toEqual([]);
  });
});

describe("sendPortalBatch", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "KCLC Staff Portal <portal@kclcministries.org>");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
    vi.stubEnv("PORTAL_RESEND_API_KEY", "re_test");
    batchSend.mockReset().mockResolvedValue({ data: { data: [] }, error: null, headers: null });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sends batches of 50, one recipient per email, never cc or bcc", async () => {
    await expect(sendPortalBatch(messages(120), "announce/p1")).resolves.toEqual({ sent: 120, failed: 0 });
    expect(BATCH_SIZE).toBe(50);
    expect(batchSend.mock.calls.map(([items]) => items.length)).toEqual([50, 50, 20]);
    for (const [items] of batchSend.mock.calls) {
      for (const item of items) {
        expect(item.to).toHaveLength(1);
        expect(item).not.toHaveProperty("cc");
        expect(item).not.toHaveProperty("bcc");
        expect(item.from).toBe("KCLC Staff Portal <portal@kclcministries.org>");
      }
    }
    expect(batchSend.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([
      "announce/p1/0",
      "announce/p1/1",
      "announce/p1/2",
    ]);
  });

  it("counts a rejected or thrown batch as failed, logs it, and keeps going", async () => {
    batchSend
      .mockResolvedValueOnce({ data: null, error: { name: "rate_limit_exceeded", message: "slow down" }, headers: null })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ data: { data: [] }, error: null, headers: null });
    await expect(sendPortalBatch(messages(120), "k")).resolves.toEqual({ sent: 20, failed: 100 });
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it("sends nothing and fails safely without a Resend key", async () => {
    vi.stubEnv("PORTAL_RESEND_API_KEY", "");
    await expect(sendPortalBatch(messages(3), "k")).resolves.toEqual({ sent: 0, failed: 3 });
    expect(batchSend).not.toHaveBeenCalled();
  });

  it("does nothing for an empty list", async () => {
    await expect(sendPortalBatch([], "k")).resolves.toEqual({ sent: 0, failed: 0 });
    expect(batchSend).not.toHaveBeenCalled();
  });
});
