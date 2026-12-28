import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const T = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn();
const auth = { signOut: vi.fn(async (_opts: unknown) => ({ error: null })) };
const createPortalServerClient = vi.fn(async () => ({ schema: () => ({ rpc }), auth }));
const cookieSet = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ set: cookieSet, getAll: () => [] }) }));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient }));
const createPortalAdminClient = vi.fn(() => {
  throw new Error("admin client in the exit route");
});
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));
const logPortalFailure = vi.fn();
vi.mock("@/lib/portal/log", () => ({ logPortalFailure: (w: string, e: unknown) => logPortalFailure(w, e) }));

const { POST } = await import("./route");

const URL_ = "https://portal.test/api/portal/view-as/exit";
const post = (body: unknown, origin: string | null = "https://portal.test") =>
  POST(
    new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }) as never,
  );

function dbAnswers({ viewing = true, ended = true }: { viewing?: boolean; ended?: boolean } = {}) {
  rpc.mockImplementation(async (name: string) => {
    if (name === "my_view_state") return { data: [{ viewing_as_id: viewing ? T : null }], error: null };
    if (name === "end_view_as") return { data: ended, error: null };
    if (name === "lock_my_session_sensitive_folders" || name === "forget_push_endpoint") return { data: null, error: null };
    throw new Error(`unexpected rpc ${name}`);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  dbAnswers();
});

describe("POST /api/portal/view-as/exit", () => {
  it("refuses a cross-origin post", async () => {
    for (const origin of ["https://evil.test", "null", null]) {
      const res = await post({ reason: "exit" }, origin);
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses an unknown reason", async () => {
    for (const body of [{ reason: "idle" }, { reason: "expired" }, {}, "not json", { reason: "exit", extra: 1 }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ends with the reason and returns next for exit, switch and sign_out", async () => {
    const expected = { exit: `/portal/admin/people/${T}`, switch: "/portal/admin/people", sign_out: "/portal/sign-in" };
    for (const [reason, next] of Object.entries(expected)) {
      rpc.mockClear();
      const res = await post({ reason });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(await res.json()).toEqual({ next });
      expect(rpc.mock.calls.map((c) => c[0]).slice(0, 2)).toEqual(["my_view_state", "end_view_as"]);
      expect(rpc).toHaveBeenCalledWith("end_view_as", { p_reason: reason });
    }
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("not viewing returns next without logging", async () => {
    dbAnswers({ viewing: false, ended: false });
    const res = await post({ reason: "exit" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/portal/admin/people" });
    expect(logPortalFailure).not.toHaveBeenCalled();
  });

  it("still ends the view when the state read fails, and falls back to People for exit", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "my_view_state" ? { data: null, error: { code: "XX000" } } : { data: true, error: null },
    );
    const res = await post({ reason: "exit" });
    expect(await res.json()).toEqual({ next: "/portal/admin/people" });
    expect(rpc).toHaveBeenCalledWith("end_view_as", { p_reason: "exit" });
  });

  it("answers 503 when the view couldn’t be ended", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "my_view_state" ? { data: [{ viewing_as_id: T }], error: null } : { data: null, error: { code: "XX000" } },
    );
    const res = await post({ reason: "exit" });
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(logPortalFailure).toHaveBeenCalledWith("view-as exit", expect.objectContaining({ code: "XX000" }));
  });

  it("sign_out signs the session out on the server and clears the portal cookies", async () => {
    const res = await post({ reason: "sign_out" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/portal/sign-in" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(rpc).toHaveBeenCalledWith("lock_my_session_sensitive_folders");
    const cleared = cookieSet.mock.calls.map((c) => [c[0], c[1], c[2]?.maxAge]);
    expect(cleared).toEqual([
      ["portal_mode", "", 0],
      ["portal_seen", "", 0],
    ]);
    // The view ends first, while the session still exists.
    const order = rpc.mock.calls.map((c) => c[0]);
    expect(order.indexOf("end_view_as")).toBeLessThan(order.indexOf("lock_my_session_sensitive_folders"));
  });

  it("sign_out still signs out when end_view_as errors", async () => {
    rpc.mockImplementation(async (name: string) => {
      if (name === "my_view_state") return { data: [{ viewing_as_id: T }], error: null };
      if (name === "end_view_as") return { data: null, error: { code: "XX000" } };
      return { data: null, error: null };
    });
    const res = await post({ reason: "sign_out" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/portal/sign-in" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("sign_out still signs out when end_view_as throws", async () => {
    rpc.mockImplementation(async (name: string) => {
      if (name === "end_view_as") throw new Error("network");
      return { data: name === "my_view_state" ? [{ viewing_as_id: T }] : null, error: null };
    });
    const res = await post({ reason: "sign_out" });
    expect(res.status).toBe(200);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("sign_out forgets this device’s alert subscription when it’s sent", async () => {
    const device = {
      endpoint: "https://fcm.googleapis.com/fcm/send/device-one",
      keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
    };
    const res = await post({ reason: "sign_out", device });
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("forget_push_endpoint", { p_endpoint: device.endpoint, p_p256dh: device.keys.p256dh, p_auth: device.keys.auth });
  });

  it("exit and switch never sign out", async () => {
    for (const reason of ["exit", "switch"]) await post({ reason });
    dbAnswers({ viewing: true });
    rpc.mockImplementation(async (name: string) =>
      name === "my_view_state" ? { data: [{ viewing_as_id: T }], error: null } : { data: null, error: { code: "XX000" } },
    );
    await post({ reason: "exit" });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});
