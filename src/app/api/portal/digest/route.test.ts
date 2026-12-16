import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// No real email, ever: Resend must never be constructed, and the batch and
// single senders are fakes that only record calls.
const resendConstructed = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    constructor() {
      resendConstructed();
    }
  },
}));
const sendPortalBatch = vi.fn(async () => ({ sent: 0, failed: 0 }));
vi.mock("@/lib/portal/email/batch", () => ({ sendPortalBatch }));
const sendPortalEmail = vi.fn(async () => true);
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));
// Any database read in these tests is a failure: the guards come first.
const createPortalAdminClient = vi.fn(() => {
  throw new Error("no database in route tests");
});
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const route = await import("./route");
const { GET } = route;

const SECRET = "s".repeat(40);
const call = (auth?: string) => GET(new Request("http://localhost/api/portal/digest", auth ? { headers: { authorization: auth } } : {}));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-03-15T11:02:00Z"), toFake: ["Date"] });
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("PORTAL_DIGEST_ENABLED", "");
  vi.stubEnv("PORTAL_DIGEST_ONLY_TO", "");
  vi.stubEnv("PORTAL_DIGEST_ALERT_EMAIL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@send.kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  expect(resendConstructed).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/portal/digest", () => {
  it("401 without a bearer, with a wrong secret of the same length, and when CRON_SECRET is unset", async () => {
    for (const auth of [undefined, `Bearer ${"x".repeat(40)}`, `Bearer ${SECRET.slice(1)}`, SECRET, `Basic ${SECRET}`]) {
      const res = await call(auth);
      expect(res.status, String(auth)).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(401);
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "short-secret");
    expect((await call("Bearer short-secret")).status).toBe(401);
    expect(sendPortalBatch).not.toHaveBeenCalled();
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it('200 {"status":"disabled"} when PORTAL_DIGEST_ENABLED is unset, and the batch sender is never called', async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "disabled" });
    expect(sendPortalBatch).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("the late-morning missed-run check is also disabled while the switch is off", async () => {
    vi.setSystemTime(new Date("2027-03-15T16:00:00Z"));
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ status: "disabled" });
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("answers 500 when the run failed, so the cron log shows it", async () => {
    vi.stubEnv("PORTAL_DIGEST_ENABLED", "true");
    vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
    // 7:02 AM EDT: the send window. The database client throws, so the claim fails.
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "failed" });
    expect(sendPortalBatch).not.toHaveBeenCalled();
  });

  it("is dynamic, never cached, and runs on the default Node runtime", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect(route.maxDuration).toBe(60);
    expect("runtime" in route).toBe(false);
  });
});

describe("vercel.json", () => {
  it("schedules /api/portal/digest at 0 11 * * 1, 0 12 * * 1 and 0 16 * * 1, the storage sweep hourly at :17, the push and security alert drains every minute and the word-draft reminder on Tuesdays", () => {
    const file = path.resolve(__dirname, "../../../../../vercel.json");
    const config = JSON.parse(readFileSync(file, "utf8")) as { crons?: { path: string; schedule: string }[] };
    expect(config.crons).toEqual([
      { path: "/api/portal/digest", schedule: "0 11 * * 1" },
      { path: "/api/portal/digest", schedule: "0 12 * * 1" },
      { path: "/api/portal/digest", schedule: "0 16 * * 1" },
      { path: "/api/portal/storage-sweep", schedule: "17 * * * *" },
      { path: "/api/portal/push/drain", schedule: "* * * * *" },
      { path: "/api/portal/security-alerts/drain", schedule: "* * * * *" },
      { path: "/api/portal/word-drafts/remind", schedule: "0 13 * * 2" },
      { path: "/api/portal/word-drafts/remind", schedule: "0 14 * * 2" },
    ]);
  });
});
