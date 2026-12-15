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

type Read = { data: unknown; error: unknown };

/**
 * A caller whose ministry_members lead lookup returns `leadRows` (or `error`) and whose
 * portal.my_show_online() call returns `own` (default: shown online).
 */
function caller(
  leadership: boolean,
  leadRows: unknown[] | null,
  error: unknown = null,
  own: Read = { data: true, error: null },
) {
  const leads = {
    select: () => leads,
    eq: () => leads,
    limit: async () => ({ data: leadRows, error }),
  };
  const from = vi.fn((table: string) => {
    if (table === "profiles") throw new Error("show_online is read through portal.my_show_online()");
    return leads;
  });
  const rpc = vi.fn(async () => own);
  const schema = vi.fn(() => ({ rpc }));
  return { uid: "u1", admin: false, leadership, supabase: { from, schema }, rpc, schema };
}

const ME = { id: "u1", showOnline: true };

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
    expect(await loadShellViewer()).toEqual({ admin: false, plans: true, unread: NO_UNREAD, me: ME });
    expect(c.supabase.from).not.toHaveBeenCalledWith("ministry_members");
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
    expect(await loadShellViewer()).toEqual({ admin: false, plans: false, unread: NO_UNREAD, me: null });
  });

  it("fails closed and logs when a lookup throws or errors", async () => {
    requireAdmin.mockRejectedValue(new Error("boom"));
    calendarCaller.mockResolvedValue(caller(false, null, { code: "42501" }));
    expect(await loadShellViewer()).toEqual({ admin: false, plans: false, unread: NO_UNREAD, me: ME });
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell admin check failed", "Error");
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell plans check failed", "42501");
  });

  it("carries the unread flags from loadUnread", async () => {
    const unread = { updates: true, calendar: false, forum: true };
    loadUnread.mockResolvedValue(unread);
    expect((await loadShellViewer()).unread).toEqual(unread);
  });

  it("me carries the viewer's id and own show_online, read once through portal.my_show_online()", async () => {
    requireAdmin.mockResolvedValue(null);
    const c = caller(false, [], null, { data: false, error: null });
    calendarCaller.mockResolvedValue(c);
    expect((await loadShellViewer()).me).toEqual({ id: "u1", showOnline: false });
    expect(c.schema).toHaveBeenCalledWith("portal");
    expect(c.rpc).toHaveBeenCalledTimes(1);
    expect(c.rpc).toHaveBeenCalledWith("my_show_online");
    expect(c.supabase.from).not.toHaveBeenCalledWith("profiles");
    expect(calendarCaller).toHaveBeenCalledTimes(1);
  });

  it("me fails closed to null and logs when the profile read errors or finds no row", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockResolvedValue(caller(false, [], null, { data: null, error: { code: "42501" } }));
    expect((await loadShellViewer()).me).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell me failed", "42501");
    calendarCaller.mockResolvedValue(caller(false, [], null, { data: null, error: null }));
    expect((await loadShellViewer()).me).toBeNull();
  });

  it("me is null and every reader fails closed when the session lookup throws", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockRejectedValue(new Error("boom"));
    expect(await loadShellViewer()).toEqual({ admin: false, plans: false, unread: NO_UNREAD, me: null });
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell me failed", "Error");
  });
});
