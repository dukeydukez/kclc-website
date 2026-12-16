import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("web-push", () => ({ sendNotification: vi.fn(), setVapidDetails: vi.fn(), WebPushError: class extends Error {} }));
// The real wording table, watched so the test can see exactly what a payload is built from.
vi.mock("./payload", async () => {
  const real = await vi.importActual<typeof import("./payload")>("./payload");
  return { ...real, buildPayload: vi.fn(real.buildPayload) };
});

const { drainPushOutbox } = await import("./drain");
const { buildPayload } = await import("./payload");
type SendResult = import("./send").SendResult;

const ROW = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
const POST = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";
const DEV1 = "6a0c1f4e-2b3d-4c5e-8f9a-0b1c2d3e4f5a";
const DEV2 = "7b1d2a5f-3c4e-4d6f-9a0b-1c2d3e4f5a6b";
const FCM = "https://fcm.googleapis.com/fcm/send/abc";
const APPLE = "https://web.push.apple.com/QAbc";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const device = (id: string, endpoint: string) => ({ id, endpoint, p256dh: "p".repeat(87), auth: "a".repeat(22) });

type ClaimRow = {
  id: string;
  profile_id: string;
  category: string;
  variant: string;
  ref_id: string | null;
  link_id: string | null;
  item_count: number | null;
  badge: number;
  subscriptions: unknown;
};

const row = (over: Partial<ClaimRow> = {}): ClaimRow => ({
  id: ROW,
  profile_id: uuid(999),
  category: "updates",
  variant: "new",
  ref_id: POST,
  link_id: POST,
  item_count: null,
  badge: 4,
  subscriptions: [device(DEV1, FCM)],
  ...over,
});

type RpcResult = { data: unknown; error: { code: string } | null };
let claims: RpcResult[];
const defaultRpc = async (name: string, _args?: unknown): Promise<RpcResult> => {
  if (name === "claim_push_batch") return claims.shift() ?? { data: [], error: null };
  if (name === "skip_due_push") return { data: 3, error: null };
  return { data: null, error: null };
};
const rpc = vi.fn(defaultRpc);
const client = vi.fn(() => ({ schema: (_s: "portal") => ({ rpc }) }));

let results: Record<string, SendResult>;
const defaultSend = async (target: { id: string }, _payload?: unknown, _options?: unknown): Promise<{ result: SendResult; status: number | null }> => ({
  result: results[target.id] ?? "delivered",
  status: 201,
});
const send = vi.fn(defaultSend);

const deps = (over: Record<string, unknown> = {}) => ({ client, send, ...over }) as never;
const calls = (name: string) => rpc.mock.calls.filter((c) => c[0] === name);
const finished = () => calls("finish_push").flatMap((c) => (c[1] as { p_results: unknown[] }).p_results);

// 22:00 and 10:00 Toronto on Wednesday, December 16, 2026 (EST, UTC-5).
const AT_2200 = new Date("2026-12-17T03:00:00Z");
const AT_1000 = new Date("2026-12-16T15:00:00Z");

beforeEach(() => {
  vi.stubEnv("PORTAL_PUSH_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("VAPID_SUBJECT", "mailto:admin@kclcministries.org");
  claims = [];
  results = {};
  vi.clearAllMocks();
  rpc.mockReset().mockImplementation(defaultRpc);
  send.mockReset().mockImplementation(defaultSend);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ZERO = { claimed: 0, sent: 0, retried: 0, dead: 0, released: 0, skippedRows: 0, skipped: null };

describe("drainPushOutbox: switches", () => {
  it("switch off: calls skip_due_push and nothing else", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toEqual({ ...ZERO, skippedRows: 3, skipped: "disabled" });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["skip_due_push"]);
    expect(send).not.toHaveBeenCalled();
  });

  it("missing VAPID: skipped config, one log, nothing skipped or claimed", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toEqual({ ...ZERO, skipped: "config" });
    expect(rpc).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe("drainPushOutbox: quiet hours go into the claim", () => {
  it("at 22:00 Toronto, p_quiet_until is the next 07:00", async () => {
    await drainPushOutbox({ now: AT_2200, deps: deps() });
    expect(calls("claim_push_batch")[0]?.[1]).toEqual({ p_limit: 50, p_quiet_until: "2026-12-17T12:00:00.000Z" });
  });

  it("at 10:00 on a weekday, p_quiet_until is null", async () => {
    await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(calls("claim_push_batch")[0]?.[1]).toEqual({ p_limit: 50, p_quiet_until: null });
  });

  it("a claimed test row at 22:00 is still sent (the claim alone decides what is held)", async () => {
    claims = [{ data: [row({ category: "test", variant: "new", ref_id: null, link_id: null })], error: null }];
    const out = await drainPushOutbox({ now: AT_2200, deps: deps() });
    expect(out).toMatchObject({ claimed: 1, sent: 1 });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("drainPushOutbox: outcomes", () => {
  it("one delivered and one gone device: the row is sent and the gone device reported", async () => {
    claims = [{ data: [row({ subscriptions: [device(DEV1, FCM), device(DEV2, APPLE)] })], error: null }];
    results = { [DEV2]: "gone" };
    send.mockImplementation(async (t: { id: string }) =>
      t.id === DEV2 ? { result: "gone" as const, status: 410 } : { result: "delivered" as const, status: 201 },
    );
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toEqual({ ...ZERO, claimed: 1, sent: 1 });
    expect(finished()).toEqual([
      {
        id: ROW,
        outcome: "sent",
        devices: [
          { id: DEV1, result: "delivered", status: 201 },
          { id: DEV2, result: "gone", status: 410 },
        ],
      },
    ]);
  });

  it("every device retry: the row is retry, and devices report failed", async () => {
    claims = [{ data: [row({ subscriptions: [device(DEV1, FCM), device(DEV2, APPLE)] })], error: null }];
    results = { [DEV1]: "retry", [DEV2]: "retry" };
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toEqual({ ...ZERO, claimed: 1, retried: 1 });
    expect(finished()[0]).toMatchObject({ outcome: "retry", devices: [{ result: "failed" }, { result: "failed" }] });
  });

  it("maps every send result to the finish_push device result the SQL defines", async () => {
    const kinds: SendResult[] = ["delivered", "gone", "retry", "too_big", "device_failed", "config"];
    const subs = kinds.map((_, i) => device(uuid(i + 1), FCM));
    kinds.forEach((k, i) => (results[uuid(i + 1)] = k));
    claims = [{ data: [row({ subscriptions: subs })], error: null }];
    await drainPushOutbox({ now: AT_1000, deps: deps() });
    const devices = (finished()[0] as { devices: { result: string }[] }).devices.map((d) => d.result);
    expect(devices).toEqual(["delivered", "gone", "failed", "failed", "device_failed", "config"]);
  });

  it("too_big and device_failed alone: the row is dead", async () => {
    claims = [{ data: [row({ subscriptions: [device(DEV1, FCM), device(DEV2, FCM)] })], error: null }];
    results = { [DEV1]: "too_big", [DEV2]: "device_failed" };
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toMatchObject({ dead: 1 });
    expect(finished()[0]).toMatchObject({ outcome: "dead" });
  });

  it("config on every device: the row is retry (backoff, dead at 5) and one push config failure is logged per run", async () => {
    claims = [
      {
        data: [
          row({ id: uuid(1), subscriptions: [device(DEV1, APPLE)] }),
          row({ id: uuid(2), subscriptions: [device(DEV2, APPLE)] }),
        ],
        error: null,
      },
    ];
    results = { [DEV1]: "config", [DEV2]: "config" };
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toMatchObject({ claimed: 2, retried: 2, dead: 0 });
    expect(finished()).toMatchObject([{ outcome: "retry" }, { outcome: "retry" }]);
    const configLogs = vi.mocked(console.error).mock.calls.filter((c) => String(c[0]).includes("push config"));
    expect(configLogs).toHaveLength(1);
  });

  it("builds each payload from category, variant, link_id, item_count and badge only", async () => {
    claims = [{ data: [row({ category: "forum_replies", ref_id: uuid(77), link_id: POST, badge: 9 })], error: null }];
    await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(buildPayload).toHaveBeenCalledWith({ category: "forum_replies", variant: "new", linkId: POST, itemCount: null, badge: 9 });
    const sentPayload = send.mock.calls[0]?.[1] as unknown as { url: string };
    expect(sentPayload.url).toBe(`/portal/forum/${POST}`);
  });

  it("a row whose wording can't be built is dead and nothing is sent", async () => {
    claims = [{ data: [row({ variant: "unknown" })], error: null }];
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toMatchObject({ claimed: 1, dead: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(finished()[0]).toEqual({ id: ROW, outcome: "dead", devices: [] });
  });

  it("never sends to an endpoint off the four push services; that device reports config", async () => {
    claims = [{ data: [row({ subscriptions: [device(DEV1, "https://evil.example/x"), device(DEV2, FCM)] })], error: null }];
    await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ id: DEV2 });
    expect(finished()[0]).toMatchObject({
      outcome: "sent",
      devices: [{ id: DEV1, result: "config", status: null }, { id: DEV2, result: "delivered" }],
    });
  });
});

describe("drainPushOutbox: limits and failures", () => {
  it("keeps at most six sends in flight", async () => {
    claims = [{ data: Array.from({ length: 10 }, (_, i) => row({ id: uuid(i + 1), subscriptions: [device(uuid(100 + i), FCM)] })), error: null }];
    let inFlight = 0;
    let most = 0;
    send.mockImplementation(async () => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return { result: "delivered" as const, status: 201 };
    });
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toMatchObject({ claimed: 10, sent: 10 });
    expect(most).toBe(6);
  });

  it("claims again while full batches come back, and stops at an empty one", async () => {
    const batch = (start: number) =>
      Array.from({ length: 50 }, (_, i) => row({ id: uuid(start + i), subscriptions: [device(uuid(5000 + start + i), FCM)] }));
    claims = [
      { data: batch(0), error: null },
      { data: [], error: null },
    ];
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(calls("claim_push_batch")).toHaveLength(2);
    expect(out).toMatchObject({ claimed: 50, sent: 50 });
  });

  it("stops when the budget runs out: no new claim, unstarted rows are released, counts returned", async () => {
    let t = 0;
    const clock = () => t;
    send.mockImplementation(async () => {
      await Promise.resolve();
      t += 1000;
      return { result: "delivered" as const, status: 201 };
    });
    claims = [
      { data: Array.from({ length: 50 }, (_, i) => row({ id: uuid(i + 1), subscriptions: [device(uuid(200 + i), FCM)] })), error: null },
      { data: [row()], error: null },
    ];
    const out = await drainPushOutbox({ now: AT_1000, budgetMs: 2500, deps: deps({ clock }) });
    expect(calls("claim_push_batch")).toHaveLength(1);
    expect(out.claimed).toBe(50);
    expect(out.sent).toBeGreaterThan(0);
    expect(out.released).toBeGreaterThan(0);
    expect(out.retried).toBe(0);
    expect(out.sent + out.released).toBe(50);
    expect(finished()).toHaveLength(50);
    const released = finished().filter((r) => (r as { outcome: string }).outcome === "release");
    expect(released).toHaveLength(out.released);
    for (const r of released) expect(r).toMatchObject({ devices: [] });
  });

  it("no device send starts after the cutoff: a half-sent row retries, an unstarted row is released (fake timers)", async () => {
    vi.useFakeTimers();
    try {
      const starts: number[] = [];
      send.mockImplementation(async () => {
        starts.push(Date.now());
        await new Promise((r) => setTimeout(r, 4000));
        return { result: "delivered" as const, status: 201 };
      });
      const ROW_A = uuid(1);
      const ROW_B = uuid(2);
      const aDevices = Array.from({ length: 8 }, (_, i) => device(uuid(300 + i), FCM));
      claims = [
        {
          data: [row({ id: ROW_A, subscriptions: aDevices }), row({ id: ROW_B, subscriptions: [device(uuid(400), FCM)] })],
          error: null,
        },
      ];
      const t0 = Date.now();
      const pending = drainPushOutbox({ now: AT_1000, budgetMs: 3000, deps: deps() });
      await vi.advanceTimersByTimeAsync(20_000);
      const out = await pending;

      // Six sends at t0 (the in-flight cap); at 4 s the cutoff (3 s) has passed, so nothing else starts.
      expect(starts).toHaveLength(6);
      expect(starts.every((t) => t - t0 < 3000)).toBe(true);
      const byId = Object.fromEntries(finished().map((r) => [(r as { id: string }).id, r]));
      expect(byId[ROW_A]).toMatchObject({ outcome: "retry" });
      expect((byId[ROW_A] as { devices: unknown[] }).devices).toHaveLength(6);
      expect(byId[ROW_B]).toEqual({ id: ROW_B, outcome: "release", devices: [] });
      expect(out).toMatchObject({ claimed: 2, retried: 1, released: 1, sent: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("claims no new batch unless more than the 10 second send limit is left (the first batch always goes)", async () => {
    let t = 0;
    const clock = () => t;
    const full = (start: number) =>
      Array.from({ length: 50 }, (_, i) => row({ id: uuid(start + i), subscriptions: [device(uuid(7000 + start + i), FCM)] }));
    // 10.5 s budget, 1 s spent on the first batch: 9.5 s left, under the 10 s send limit.
    claims = [{ data: full(0), error: null }, { data: full(100), error: null }];
    send.mockImplementation(async () => ({ result: "delivered" as const, status: 201 }));
    rpc.mockImplementation(async (name: string, args?: unknown) => {
      if (name === "finish_push") t += 1000;
      return defaultRpc(name, args);
    });
    await drainPushOutbox({ now: AT_1000, budgetMs: 10_500, deps: deps({ clock }) });
    expect(calls("claim_push_batch")).toHaveLength(1);

    // With 12 s budget, 11 s is left after the first: a second batch is claimed.
    t = 0;
    rpc.mockClear();
    claims = [{ data: full(200), error: null }, { data: [], error: null }];
    await drainPushOutbox({ now: AT_1000, budgetMs: 12_000, deps: deps({ clock }) });
    expect(calls("claim_push_batch")).toHaveLength(2);

    // A budget under the send limit (a nudge's 8 s) still makes its first claim.
    t = 0;
    rpc.mockClear();
    claims = [{ data: [row()], error: null }];
    await drainPushOutbox({ now: AT_1000, budgetMs: 8000, deps: deps({ clock }) });
    expect(calls("claim_push_batch")).toHaveLength(1);
  });

  it("a row whose only devices fail the host check is dead, not released", async () => {
    claims = [{ data: [row({ subscriptions: [device(DEV1, "https://evil.example/x")] })], error: null }];
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toMatchObject({ dead: 1, released: 0 });
  });

  it("a claim RPC error returns the counts so far and never throws", async () => {
    claims = [{ data: null, error: { code: "57014" } }];
    await expect(drainPushOutbox({ now: AT_1000, deps: deps() })).resolves.toEqual(ZERO);
    expect(console.error).toHaveBeenCalled();
  });

  it("a finish_push error is logged and the counts so far come back", async () => {
    claims = [{ data: [row()], error: null }];
    rpc.mockImplementationOnce(async () => claims.shift() as RpcResult).mockImplementationOnce(async () => ({ data: null, error: { code: "22023" } }));
    const out = await drainPushOutbox({ now: AT_1000, deps: deps() });
    expect(out).toMatchObject({ claimed: 1, sent: 1 });
    expect(calls("claim_push_batch")).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });

  it("a client that throws never escapes", async () => {
    const out = await drainPushOutbox({
      now: AT_1000,
      deps: deps({
        client: () => {
          throw new Error("SUPABASE_SECRET_KEY is not set");
        },
      }),
    });
    expect(out).toEqual(ZERO);
  });

  it("a skip_due_push error with the switch off still returns, with zero skipped", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "false");
    rpc.mockImplementationOnce(async () => ({ data: null, error: { code: "42501" } }));
    expect(await drainPushOutbox({ now: AT_1000, deps: deps() })).toEqual({ ...ZERO, skipped: "disabled" });
  });
});
