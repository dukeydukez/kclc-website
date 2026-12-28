import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const T = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn();
const createPortalServerClient = vi.fn(async () => ({ schema: () => ({ rpc }) }));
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
      expect(rpc.mock.calls.map((c) => c[0])).toEqual(["my_view_state", "end_view_as"]);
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
});
