import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("web-push", () => ({ sendNotification: vi.fn(), setVapidDetails: vi.fn(), WebPushError: class extends Error {} }));

// A fake service-role client: every RPC is recorded, nothing touches the network.
type RpcResult = { data: unknown; error: { code: string } | null };
let due: RpcResult;
let claims: RpcResult[];
const rpc = vi.fn(async (name: string, _args?: unknown): Promise<RpcResult> => {
  if (name === "push_due") return due;
  if (name === "claim_push_batch") return claims.shift() ?? { data: [], error: null };
  if (name === "skip_due_push") return { data: 2, error: null };
  return { data: null, error: null };
});
const createPortalAdminClient = vi.fn(() => ({ schema: () => ({ rpc }) }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

// The sender is faked at the push-service boundary; the drain and route are real.
const sendToDevice = vi.fn(async () => ({ result: "delivered" as const, status: 201 }));
vi.mock("@/lib/portal/push/send", () => ({ sendToDevice }));

const route = await import("./route");
const { GET } = route;

const SECRET = "s".repeat(40);
const URL_ = "http://localhost/api/portal/push/drain";
const call = (auth?: string) => GET(new Request(URL_, auth ? { headers: { authorization: auth } } : {}));
const names = () => rpc.mock.calls.map((c) => c[0]);
const claimArgs = () => rpc.mock.calls.filter((c) => c[0] === "claim_push_batch").map((c) => c[1]);

const ROW = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
const POST = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";
const queuedRow = {
  id: ROW,
  profile_id: "11111111-1111-4111-8111-111111111111",
  category: "updates",
  variant: "new",
  ref_id: POST,
  link_id: POST,
  item_count: null,
  badge: 1,
  subscriptions: [
    { id: "6a0c1f4e-2b3d-4c5e-8f9a-0b1c2d3e4f5a", endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: "p".repeat(87), auth: "a".repeat(22) },
  ],
};

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("PORTAL_PUSH_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("VAPID_SUBJECT", "mailto:admin@kclcministries.org");
  due = { data: true, error: null };
  claims = [];
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("route config", () => {
  it("exports only Next route fields and handlers", () => {
    expect(Object.keys(route).sort()).toEqual(["DELETE", "GET", "PATCH", "POST", "PUT", "dynamic", "maxDuration", "runtime"]);
  });

  it("runs on Node, never cached, with a 30 second limit", () => {
    expect(route.runtime).toBe("nodejs");
    expect(route.dynamic).toBe("force-dynamic");
    expect(route.maxDuration).toBe(30);
  });
});

describe("GET /api/portal/push/drain", () => {
  it("401 without auth, with a wrong bearer, or with no CRON_SECRET, and never builds a client", async () => {
    for (const auth of [undefined, `Bearer ${"x".repeat(40)}`, SECRET, `Basic ${SECRET}`]) {
      const res = await call(auth);
      expect(res.status, String(auth)).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(401);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("200 { due: false } without draining when nothing is due", async () => {
    due = { data: false, error: null };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ due: false });
    expect(names()).toEqual(["push_due"]);
  });

  it("{ due: false } with the switch off too: push_due decides first", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    due = { data: false, error: null };
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ due: false });
    expect(names()).toEqual(["push_due"]);
  });

  it("200 with counts only when due: push_due first, then the drain", async () => {
    claims = [{ data: [queuedRow], error: null }];
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ claimed: 1, sent: 1, retried: 0, dead: 0, released: 0, skippedRows: 0, skipped: null });
    expect(names()[0]).toBe("push_due");
  });

  it("drains with a 15 second budget, so a 10 second send tail and finish_push stay under maxDuration", async () => {
    const drain = await import("@/lib/portal/push/drain");
    const spy = vi.spyOn(drain, "drainPushOutbox");
    expect(drain.CRON_DRAIN_BUDGET_MS).toBe(15_000);
    expect(drain.CRON_DRAIN_BUDGET_MS + 10_000).toBeLessThan(route.maxDuration * 1000);
    await call(`Bearer ${SECRET}`);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ budgetMs: 15_000 }));
  });

  it("with the switch off, due rows are skipped and nothing is sent", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "false");
    const res = await call(`Bearer ${SECRET}`);
    expect(await res.json()).toEqual({ claimed: 0, sent: 0, retried: 0, dead: 0, released: 0, skippedRows: 2, skipped: "disabled" });
    expect(names()).toEqual(["push_due", "skip_due_push"]);
    expect(sendToDevice).not.toHaveBeenCalled();
  });

  it("500 and a log when push_due fails", async () => {
    due = { data: null, error: { code: "57014" } };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ status: "failed" });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("[portal] push due"), "57014");
  });

  it("405 on POST and the other methods", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const handler = route[method];
      const res = await handler();
      expect(res.status, method).toBe(405);
      expect(res.headers.get("allow")).toBe("GET");
    }
  });
});

// The sweep alone (preflight ruling F19). The quiet-hours hold and release are
// SQL behaviour, proven by the Task 3 PGlite tests through p_quiet_until; this
// proves the route asks for them correctly with no nudge involved. The
// end-to-end overnight proof on the hosted database is Task 10 Step 6.
describe("the sweep alone", () => {
  it("a row queued with no nudge is sent by one GET", async () => {
    claims = [{ data: [queuedRow], error: null }];
    await call(`Bearer ${SECRET}`);
    expect(sendToDevice).toHaveBeenCalledTimes(1);
    const finish = rpc.mock.calls.find((c) => c[0] === "finish_push")?.[1] as { p_results: unknown[] };
    expect(finish.p_results).toEqual([
      { id: ROW, outcome: "sent", devices: [{ id: queuedRow.subscriptions[0]?.id, result: "delivered", status: 201 }] },
    ]);
  });

  it("passes the right p_quiet_until at 22:01, 06:59 and 07:00 Toronto", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const at = async (iso: string) => {
      vi.setSystemTime(new Date(iso));
      rpc.mockClear();
      await call(`Bearer ${SECRET}`);
      return claimArgs()[0];
    };
    // Wednesday, December 16, 2026, 22:01 EST: held until 07:00 Thursday.
    expect(await at("2026-12-17T03:01:00Z")).toEqual({ p_limit: 50, p_quiet_until: "2026-12-17T12:00:00.000Z" });
    // 06:59 Thursday: still held until 07:00.
    expect(await at("2026-12-17T11:59:00Z")).toEqual({ p_limit: 50, p_quiet_until: "2026-12-17T12:00:00.000Z" });
    // 07:00 Thursday: nothing held, so the held rows are claimed.
    expect(await at("2026-12-17T12:00:00Z")).toEqual({ p_limit: 50, p_quiet_until: null });
  });
});

describe("vercel.json", () => {
  it("runs the push drain every minute, beside the existing crons, which are unchanged", () => {
    const file = path.resolve(__dirname, "../../../../../../vercel.json");
    const config = JSON.parse(readFileSync(file, "utf8")) as { crons?: { path: string; schedule: string }[] };
    expect(config.crons).toContainEqual({ path: "/api/portal/push/drain", schedule: "* * * * *" });
    expect(config.crons?.filter((c) => c.path === "/api/portal/push/drain")).toHaveLength(1);
    expect(config.crons?.filter((c) => c.path !== "/api/portal/push/drain")).toEqual([
      { path: "/api/portal/digest", schedule: "0 11 * * 1" },
      { path: "/api/portal/digest", schedule: "0 12 * * 1" },
      { path: "/api/portal/digest", schedule: "0 16 * * 1" },
      { path: "/api/portal/storage-sweep", schedule: "17 * * * *" },
      { path: "/api/portal/security-alerts/drain", schedule: "* * * * *" },
      { path: "/api/portal/word-drafts/remind", schedule: "0 13 * * 2" },
      { path: "/api/portal/word-drafts/remind", schedule: "0 14 * * 2" },
    ]);
  });
});
