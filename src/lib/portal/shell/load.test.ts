import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const requireAdmin = vi.fn();
vi.mock("@/lib/portal/admin/guard", () => ({
  requireAdmin: () => requireAdmin(),
}));

const calendarCaller = vi.fn();
vi.mock("@/lib/portal/calendar/session", () => ({
  calendarCaller: () => calendarCaller(),
}));

const loadUnread = vi.fn();
vi.mock("@/lib/portal/seen/load", () => ({ loadUnread: () => loadUnread() }));

const NO_UNREAD = { updates: false, calendar: false, forum: false };

const { loadShellViewer } = await import("./load");
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

/** A caller whose ministry_members lead lookup returns `leadRows` (or `error`). */
function caller(leadership: boolean, leadRows: unknown[] | null, error: unknown = null) {
  const query = {
    select: () => query,
    eq: () => query,
    limit: async () => ({ data: leadRows, error }),
  };
  return { uid: "u1", admin: false, leadership, supabase: { from: vi.fn(() => query) } };
}

beforeEach(() => {
  requireAdmin.mockReset();
  calendarCaller.mockReset();
  loadUnread.mockReset();
  loadUnread.mockResolvedValue(NO_UNREAD);
  errorSpy.mockClear();
});

describe("loadShellViewer", () => {
  it("admin is true only when portal.can_administer() admits the session", async () => {
    calendarCaller.mockResolvedValue(null);
    requireAdmin.mockResolvedValue({ uid: "u1" });
    expect((await loadShellViewer()).admin).toBe(true);
    requireAdmin.mockResolvedValue(null);
    expect((await loadShellViewer()).admin).toBe(false);
  });

  it("plans is true for leadership-or-above without a lead lookup", async () => {
    requireAdmin.mockResolvedValue(null);
    const c = caller(true, []);
    calendarCaller.mockResolvedValue(c);
    expect(await loadShellViewer()).toEqual({ admin: false, plans: true, unread: NO_UNREAD });
    expect(c.supabase.from).not.toHaveBeenCalled();
  });

  it("plans is true for the lead of any ministry, false for team members", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockResolvedValue(caller(false, [{ ministry_id: "m1" }]));
    expect((await loadShellViewer()).plans).toBe(true);
    calendarCaller.mockResolvedValue(caller(false, []));
    expect((await loadShellViewer()).plans).toBe(false);
  });

  it("plans is false when signed out or not approved", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockResolvedValue(null);
    expect(await loadShellViewer()).toEqual({ admin: false, plans: false, unread: NO_UNREAD });
  });

  it("fails closed and logs when a lookup throws or errors", async () => {
    requireAdmin.mockRejectedValue(new Error("boom"));
    calendarCaller.mockResolvedValue(caller(false, null, { code: "42501" }));
    expect(await loadShellViewer()).toEqual({ admin: false, plans: false, unread: NO_UNREAD });
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell admin check failed", "Error");
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell plans check failed", "42501");
  });

  it("carries the unread flags from loadUnread", async () => {
    const unread = { updates: true, calendar: false, forum: true };
    loadUnread.mockResolvedValue(unread);
    expect((await loadShellViewer()).unread).toEqual(unread);
  });
});
