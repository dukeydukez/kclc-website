import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Res = { data: unknown; error: { code?: string; message?: string } | null };

const rpc = vi.fn<(fn: string, args?: unknown) => Promise<Res>>();
const schema = vi.fn(() => ({ rpc }));
const fromCalls: { table: string; op: string; args: unknown[] }[] = [];
let deleteResult: Res = { data: null, error: null };
let user: { id: string } | null = { id: "u1" };
let requestHeaders = new Headers();

function table(name: string) {
  const q: Record<string, (...args: unknown[]) => unknown> = {};
  for (const op of ["delete", "eq", "upsert", "insert", "update", "select"]) {
    q[op] = (...args: unknown[]) => {
      fromCalls.push({ table: name, op, args });
      return q;
    };
  }
  q.then = (resolve: unknown) => (resolve as (r: Res) => unknown)(deleteResult);
  return q;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    schema,
    from: (name: string) => table(name),
  }),
}));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const nudgePushDrain = vi.fn();
vi.mock("./nudge", () => ({ nudgePushDrain }));
const loadBadgeCount = vi.fn(async () => 4);
const allowPushSave = vi.fn<(id: string) => Promise<"allowed" | "limited" | "unavailable">>(async () => "allowed");
vi.mock("../auth/throttle", () => ({ allowPushSave }));
vi.mock("../seen/load", () => ({ loadBadgeCount }));

const actions = await import("./actions");

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";
const KEYS = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
const SUB = { endpoint: ENDPOINT, keys: KEYS };
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const DEVICE_ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.stubEnv("PORTAL_PUSH_ENABLED", "true");
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  schema.mockClear();
  nudgePushDrain.mockClear();
  loadBadgeCount.mockClear();
  allowPushSave.mockReset();
  allowPushSave.mockResolvedValue("allowed");
  fromCalls.length = 0;
  deleteResult = { data: null, error: null };
  user = { id: "u1" };
  requestHeaders = new Headers({ "user-agent": IPHONE_UA });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Zod before any RPC", () => {
  it.each([
    ["savePushSubscription", () => actions.savePushSubscription({ endpoint: "http://evil.test/x", keys: KEYS })],
    ["forgetPushDevice", () => actions.forgetPushDevice({ endpoint: ENDPOINT, keys: { p256dh: "x", auth: "y" } })],
    ["removePushDevice", () => actions.removePushDevice({ id: "not-a-uuid" })],
    ["setPushPref", () => actions.setPushPref({ category: "test", on: true })],
    ["touchPushDevice", () => actions.touchPushDevice({ endpoint: "https://fcm.googleapis.com.evil.com/x" })],
  ])("%s refuses bad input", async (_name, call) => {
    const out = await call();
    expect(out.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(fromCalls).toEqual([]);
  });
});

describe("savePushSubscription", () => {
  it("passes the label derived from the user agent, never the raw string", async () => {
    rpc.mockResolvedValue({ data: DEVICE_ID, error: null });
    const out = await actions.savePushSubscription(SUB);
    expect(out).toEqual({ ok: true, deviceId: DEVICE_ID });
    expect(rpc).toHaveBeenCalledWith("save_push_subscription", {
      p_endpoint: ENDPOINT,
      p_p256dh: KEYS.p256dh,
      p_auth: KEYS.auth,
      p_device_label: "iPhone",
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("AppleWebKit");
  });

  it.each([
    ["42501", "Your session has ended. Sign in again to continue."],
    ["22023", "We couldn’t save this device. Try again."],
    ["23514", "You have 10 devices with alerts. Remove one first."],
    ["XX000", "We couldn’t do that. Try again."],
  ])("maps %s to its copy and never leaks database text", async (code, copy) => {
    rpc.mockResolvedValue({ data: null, error: { code, message: "secret database text" } });
    const out = await actions.savePushSubscription(SUB);
    expect(out).toEqual({ ok: false, error: copy });
    expect(JSON.stringify(out)).not.toContain("secret");
  });

  it("guard: an endpoint held by someone else (null from the RPC) looks the same as a save", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await actions.savePushSubscription(SUB)).toEqual({ ok: true, deviceId: null });
  });

  it("asks the per-person throttle with the caller's id before the RPC", async () => {
    rpc.mockResolvedValue({ data: DEVICE_ID, error: null });
    await actions.savePushSubscription(SUB);
    expect(allowPushSave).toHaveBeenCalledWith("u1");
    expect(allowPushSave.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[0]);
  });

  it.each([
    ["limited", "You’ve tried this a lot in the last hour. Try again later."],
    ["unavailable", "Alerts can’t be set up right now. Try again in a few minutes."],
  ] as const)("fails closed when the throttle says %s, with a friendly message and no RPC", async (verdict, copy) => {
    allowPushSave.mockResolvedValue(verdict);
    expect(await actions.savePushSubscription(SUB)).toEqual({ ok: false, error: copy });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller before the RPC", async () => {
    user = null;
    const out = await actions.savePushSubscription(SUB);
    expect(out).toEqual({ ok: false, error: "Your session has ended. Sign in again to continue." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses when the feature is off", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    expect((await actions.savePushSubscription(SUB)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("forgetPushDevice", () => {
  it("sends the endpoint and both keys in the RPC body", async () => {
    expect(await actions.forgetPushDevice(SUB)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("forget_push_endpoint", { p_endpoint: ENDPOINT, p_p256dh: KEYS.p256dh, p_auth: KEYS.auth });
  });
});

describe("removePushDevice", () => {
  it("deletes by id through the user client", async () => {
    expect(await actions.removePushDevice({ id: DEVICE_ID })).toEqual({ ok: true });
    expect(fromCalls).toEqual([
      { table: "push_subscriptions", op: "delete", args: [] },
      { table: "push_subscriptions", op: "eq", args: ["id", DEVICE_ID] },
    ]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps a refused delete to the generic copy", async () => {
    deleteResult = { data: null, error: { code: "XX000", message: "boom" } };
    expect(await actions.removePushDevice({ id: DEVICE_ID })).toEqual({ ok: false, error: "We couldn’t do that. Try again." });
  });
});

describe("setPushPref", () => {
  it("calls set_push_pref and never upserts the table", async () => {
    expect(await actions.setPushPref({ category: "birthdays", on: true })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("set_push_pref", { p_category: "birthdays", p_on: true });
    expect(fromCalls.filter((c) => c.table === "push_prefs")).toEqual([]);
  });
});

describe("touchPushDevice", () => {
  it.each([true, false])("returns owned: %s", async (owned) => {
    rpc.mockResolvedValue({ data: owned, error: null });
    expect(await actions.touchPushDevice({ endpoint: ENDPOINT })).toEqual({ ok: true, owned });
    expect(rpc).toHaveBeenCalledWith("touch_push_subscription", { p_endpoint: ENDPOINT });
  });

  it("returns ok: false on an error, never owned: false", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await actions.touchPushDevice({ endpoint: ENDPOINT })).toEqual({ ok: false });
  });

  it("returns ok: false with the feature off", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    expect(await actions.touchPushDevice({ endpoint: ENDPOINT })).toEqual({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("sendTestPush", () => {
  it("queues the test and nudges the drain once", async () => {
    expect(await actions.sendTestPush()).toEqual({ ok: true, message: "Sent. Look for it in a few seconds." });
    expect(rpc).toHaveBeenCalledWith("queue_test_push", undefined);
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
  });

  it("shows the limit copy at 54000 and doesn't nudge", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "54000" } });
    expect(await actions.sendTestPush()).toEqual({ ok: false, error: "You’ve sent three tests this hour. Try again later." });
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });
});

describe("loadMyBadge", () => {
  it("delegates to loadBadgeCount", async () => {
    expect(await actions.loadMyBadge()).toBe(4);
    expect(loadBadgeCount).toHaveBeenCalledTimes(1);
  });

  it("is null with the feature off", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    expect(await actions.loadMyBadge()).toBeNull();
    expect(loadBadgeCount).not.toHaveBeenCalled();
  });
});
