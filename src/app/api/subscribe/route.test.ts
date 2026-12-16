import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const allowFormSubmission = vi.fn();
vi.mock("@/lib/portal/auth/throttle", () => ({ allowFormSubmission }));

const { POST } = await import("./route");

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const beehiivBody = () => JSON.parse(String((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body)) as Record<string, unknown>;

beforeEach(() => {
  allowFormSubmission.mockReset();
  allowFormSubmission.mockResolvedValue("allowed");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/subscribe", () => {
  it("subscribes a trimmed, lowercased email", async () => {
    const res = await post({ email: "  Odette@Example.COM " });
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(beehiivBody().email).toBe("odette@example.com");
  });

  it("never re-adds someone who unsubscribed, and asks new subscribers to confirm by email", async () => {
    await post({ email: "odette@example.com" });
    expect(beehiivBody()).toMatchObject({ reactivate_existing: false, double_opt_override: "on" });
  });

  it.each([
    ["not JSON", "{nope"],
    ["a JSON array", []],
    ["null", null],
    ["no email", {}],
    ["a non-string email", { email: 42 }],
    ["an invalid email", { email: "not-an-email" }],
    ["an email over 254 characters", { email: `${"a".repeat(250)}@example.com` }],
  ])("returns 400 for %s and calls nobody", async (_label, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(Object.keys(await res.json())).toEqual(["error"]);
    expect(fetch).not.toHaveBeenCalled();
    expect(allowFormSubmission).not.toHaveBeenCalled();
  });

  it("asks the throttle with the subscribe action and the client IP", async () => {
    await post({ email: "odette@example.com" });
    expect(allowFormSubmission).toHaveBeenCalledWith("subscribe", "203.0.113.9");
  });

  it("returns 429 and doesn't call beehiiv when refused", async () => {
    allowFormSubmission.mockResolvedValue("limited");
    const res = await post({ email: "odette@example.com" });
    expect(res.status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns 503 and doesn't call beehiiv when the check can't run", async () => {
    allowFormSubmission.mockResolvedValue("unavailable");
    const res = await post({ email: "odette@example.com" });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: "We couldn't send that right now. Please try again in a few minutes.",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns 500 when beehiiv refuses", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 500 }));
    const res = await post({ email: "odette@example.com" });
    expect(res.status).toBe(500);
  });
});
