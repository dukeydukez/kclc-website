import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const { sendPortalEmail } = await import("./send");

const message = { to: "admin@example.com", subject: "Hello", html: "<p>Hi</p>", text: "Hi" };

describe("sendPortalEmail", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "KCLC Staff Portal <portal@kclcministries.org>");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
    vi.stubEnv("PORTAL_RESEND_API_KEY", "re_test");
    send.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("returns false without calling Resend when the key is absent", async () => {
    vi.stubEnv("PORTAL_RESEND_API_KEY", "");
    await expect(sendPortalEmail(message)).resolves.toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the subject, which can carry a sender's name, out of the missing-key warning", async () => {
    vi.stubEnv("PORTAL_RESEND_API_KEY", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await sendPortalEmail({ ...message, subject: "Message from Ana Nwosu via the KCLC staff portal" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("Ana Nwosu");
  });

  it("returns false when the portal env is incomplete", async () => {
    vi.stubEnv("PORTAL_EMAIL_FROM", "");
    await expect(sendPortalEmail(message)).resolves.toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("returns false when Resend reports an error", async () => {
    send.mockResolvedValue({ data: null, error: { name: "validation_error", message: "bad" } });
    await expect(sendPortalEmail(message)).resolves.toBe(false);
  });

  it("returns false when Resend throws", async () => {
    send.mockRejectedValue(new Error("network"));
    await expect(sendPortalEmail(message)).resolves.toBe(false);
  });

  it("sends from PORTAL_EMAIL_FROM and returns true", async () => {
    send.mockResolvedValue({ data: { id: "1" }, error: null });
    await expect(sendPortalEmail({ ...message, replyTo: "m@example.com" })).resolves.toBe(true);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "KCLC Staff Portal <portal@kclcministries.org>",
        to: ["admin@example.com"],
        subject: "Hello",
        html: "<p>Hi</p>",
        text: "Hi",
        replyTo: "m@example.com",
      }),
    );
  });

  it("passes an idempotency key to Resend only when one is given", async () => {
    send.mockResolvedValue({ data: { id: "1" }, error: null });
    await sendPortalEmail({ ...message, idempotencyKey: "portal-digest-missed/2027-03-15" });
    expect(send.mock.calls.at(-1)?.[1]).toEqual({ idempotencyKey: "portal-digest-missed/2027-03-15" });
    expect(send.mock.calls.at(-1)?.[0]).not.toHaveProperty("idempotencyKey");
    await sendPortalEmail(message);
    expect(send.mock.calls.at(-1)).toHaveLength(1);
  });
});
