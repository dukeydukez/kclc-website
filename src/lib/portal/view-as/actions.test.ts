import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalViewer } from "./viewer";

vi.mock("server-only", () => ({}));

const T = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN: PortalViewer = { uid: A, realUid: A, viewingAs: null };
const VIEWING: PortalViewer = {
  uid: T,
  realUid: A,
  viewingAs: { id: T, name: "Celine Robinson", firstName: "Celine", role: "staff", ministries: [], expiresAt: "2026-12-28T18:30:00Z", mfaEnrolled: true },
};

const getPortalViewer = vi.fn<() => Promise<PortalViewer | null>>();
vi.mock("./viewer", () => ({ getPortalViewer: () => getPortalViewer() }));

const rpc = vi.fn();
const createPortalServerClient = vi.fn(async () => ({ schema: () => ({ rpc }) }));
vi.mock("../supabase/server", () => ({ createPortalServerClient }));
const logPortalFailure = vi.fn();
vi.mock("../log", () => ({ logPortalFailure: (w: string, e: unknown) => logPortalFailure(w, e) }));

const { startViewAs } = await import("./actions");

beforeEach(() => {
  vi.clearAllMocks();
  getPortalViewer.mockResolvedValue(ADMIN);
  rpc.mockResolvedValue({ data: "session", error: null });
});

describe("startViewAs", () => {
  it("refuses a bad id", async () => {
    for (const id of ["", "not-a-uuid", "../etc", `${T}x`]) {
      const out = await startViewAs(id);
      expect(out.ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses when the viewer can’t be read", async () => {
    getPortalViewer.mockResolvedValue(null);
    const out = await startViewAs(T);
    expect(out.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses while already viewing: switching goes through Exit", async () => {
    getPortalViewer.mockResolvedValue(VIEWING);
    const out = await startViewAs(T);
    expect(out).toEqual({ ok: false, error: "Exit the current view first." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps 42501", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "start_view_as: not allowed" } });
    const out = await startViewAs(T);
    expect(out).toEqual({
      ok: false,
      error: "Only a Super Admin signed in with two-step sign-in can view as someone. Sign out, sign in again and try once more.",
    });
  });

  it("maps 22023", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "bad target" } });
    const out = await startViewAs(T);
    expect(out).toEqual({ ok: false, error: "You can only view as someone else whose account is approved." });
  });

  it("anything else is a neutral try-again, logged by code", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    expect(await startViewAs(T)).toEqual({ ok: false, error: "We couldn’t start viewing as them. Please try again." });
    expect(logPortalFailure).toHaveBeenCalledWith("view-as start", expect.objectContaining({ code: "XX000" }));
    rpc.mockRejectedValue(new Error("network"));
    expect(await startViewAs(T)).toEqual({ ok: false, error: "We couldn’t start viewing as them. Please try again." });
  });

  it("returns ok on success", async () => {
    const out = await startViewAs(T);
    expect(out).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("start_view_as", { p_target: T });
  });
});
