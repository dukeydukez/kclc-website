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

// Never viewing here: the view-as fields are covered in view-as.test.ts.
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewer: async () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const loadUnread = vi.fn();
vi.mock("@/lib/portal/seen/load", () => ({ loadUnread: () => loadUnread() }));

const NO_UNREAD = { updates: false, calendar: false, forum: false };

const { loadShellViewer } = await import("./load");
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

type Read = { data: unknown; error: unknown };

type Caller = {
  leadership?: boolean;
  approver?: boolean | Read;
  /** ministry_members rows for the viewer, or an error. */
  members?: Read;
  /** The writes_plan, active ministries among them, or an error. */
  planning?: Read;
  own?: Read;
};

/** A thenable query chain that resolves to `result` whatever filters are applied. */
function query(result: Read) {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "in", "limit"]) chain[op] = vi.fn(() => chain);
  chain.then = (resolve: (r: Read) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

/**
 * A caller whose portal.can_approve_plans() returns `approver`, whose
 * ministry_members and ministries reads return `members` and `planning`, and
 * whose portal.my_show_online() returns `own` (default: shown online).
 */
function caller({
  leadership = false,
  approver = false,
  members = { data: [], error: null },
  planning = { data: [], error: null },
  own = { data: true, error: null },
}: Caller = {}) {
  const from = vi.fn((table: string) => {
    if (table === "profiles") throw new Error("show_online is read through portal.my_show_online()");
    if (table === "ministry_members") return query(members);
    if (table === "ministries") return query(planning);
    throw new Error(`unexpected table ${table}`);
  });
  const rpc = vi.fn(async (name: string) => {
    if (name === "can_approve_plans") return typeof approver === "boolean" ? { data: approver, error: null } : approver;
    return own;
  });
  const schema = vi.fn(() => ({ rpc }));
  return { uid: "u1", admin: false, leadership, supabase: { from, schema }, rpc, schema };
}

const IN_PLANNING = { members: { data: [{ ministry_id: "m1" }], error: null }, planning: { data: [{ id: "m1" }], error: null } };
const IN_NON_PLANNING = { members: { data: [{ ministry_id: "m9" }], error: null }, planning: { data: [], error: null } };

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

  it("plans is true for leadership-or-above (admins included) without a membership lookup", async () => {
    requireAdmin.mockResolvedValue(null);
    for (const open of [false, true]) {
      const c = caller({ leadership: true });
      calendarCaller.mockResolvedValue(c);
      expect(await loadShellViewer(open)).toEqual({ admin: false, plans: true, unread: NO_UNREAD, me: ME, viewAs: null, viewEnded: null });
      expect(c.supabase.from).not.toHaveBeenCalledWith("ministry_members");
    }
  });

  it("plans is true for a plan approver, whatever the flag", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockResolvedValue(caller({ approver: true }));
    expect((await loadShellViewer(false)).plans).toBe(true);
    expect((await loadShellViewer(true)).plans).toBe(true);
  });

  describe("while plans aren't open to staff (PLANS_OPEN_TO_STAFF false)", () => {
    it("hides Plans from a team member of a planning ministry, without reading memberships", async () => {
      requireAdmin.mockResolvedValue(null);
      const c = caller(IN_PLANNING);
      calendarCaller.mockResolvedValue(c);
      expect((await loadShellViewer(false)).plans).toBe(false);
      expect(c.supabase.from).not.toHaveBeenCalledWith("ministry_members");
    });

    it("is no longer the default: Plans opened to staff December 15, 2026", async () => {
      const { PLANS_OPEN_TO_STAFF } = await import("@/lib/portal/plans/release");
      expect(PLANS_OPEN_TO_STAFF).toBe(true);
      requireAdmin.mockResolvedValue(null);
      calendarCaller.mockResolvedValue(caller(IN_PLANNING));
      expect((await loadShellViewer()).plans).toBe(true);
    });
  });

  describe("once plans are open to staff (PLANS_OPEN_TO_STAFF true)", () => {
    it("shows Plans to a team member of a planning ministry", async () => {
      requireAdmin.mockResolvedValue(null);
      calendarCaller.mockResolvedValue(caller(IN_PLANNING));
      expect((await loadShellViewer(true)).plans).toBe(true);
    });

    it("hides Plans from staff in no planning ministry, or in none at all", async () => {
      requireAdmin.mockResolvedValue(null);
      calendarCaller.mockResolvedValue(caller(IN_NON_PLANNING));
      expect((await loadShellViewer(true)).plans).toBe(false);
      const none = caller();
      calendarCaller.mockResolvedValue(none);
      expect((await loadShellViewer(true)).plans).toBe(false);
      expect(none.supabase.from).not.toHaveBeenCalledWith("ministries");
    });
  });

  it("plans is false when signed out or not approved", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockResolvedValue(null);
    expect(await loadShellViewer(true)).toEqual({ admin: false, plans: false, unread: NO_UNREAD, me: null, viewAs: null, viewEnded: null });
  });

  it("fails closed and logs when a lookup throws or errors", async () => {
    requireAdmin.mockRejectedValue(new Error("boom"));
    calendarCaller.mockResolvedValue(caller({ members: { data: null, error: { code: "42501" } } }));
    expect(await loadShellViewer(true)).toEqual({ admin: false, plans: false, unread: NO_UNREAD, me: ME, viewAs: null, viewEnded: null });
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell admin check failed", "Error");
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell plans check failed", "42501");
  });

  it("fails closed when the approver check errors", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockResolvedValue(caller({ approver: { data: null, error: { code: "57014" } } }));
    expect((await loadShellViewer(true)).plans).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell plans check failed", "57014");
  });

  it("carries the unread flags from loadUnread", async () => {
    const unread = { updates: true, calendar: false, forum: true };
    loadUnread.mockResolvedValue(unread);
    expect((await loadShellViewer()).unread).toEqual(unread);
  });

  it("me carries the viewer's id and own show_online, read once through portal.my_show_online()", async () => {
    requireAdmin.mockResolvedValue(null);
    const c = caller({ own: { data: false, error: null } });
    calendarCaller.mockResolvedValue(c);
    expect((await loadShellViewer()).me).toEqual({ id: "u1", showOnline: false });
    expect(c.schema).toHaveBeenCalledWith("portal");
    expect(c.rpc).toHaveBeenCalledWith("can_approve_plans");
    expect(c.rpc).toHaveBeenCalledWith("my_show_online");
    expect(c.supabase.from).not.toHaveBeenCalledWith("profiles");
    expect(calendarCaller).toHaveBeenCalledTimes(1);
  });

  it("me fails closed to null and logs when the profile read errors or finds no row", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockResolvedValue(caller({ own: { data: null, error: { code: "42501" } } }));
    expect((await loadShellViewer()).me).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell me failed", "42501");
    calendarCaller.mockResolvedValue(caller({ own: { data: null, error: null } }));
    expect((await loadShellViewer()).me).toBeNull();
  });

  it("me is null and every reader fails closed when the session lookup throws", async () => {
    requireAdmin.mockResolvedValue(null);
    calendarCaller.mockRejectedValue(new Error("boom"));
    expect(await loadShellViewer()).toEqual({ admin: false, plans: false, unread: NO_UNREAD, me: null, viewAs: null, viewEnded: null });
    expect(errorSpy).toHaveBeenCalledWith("[portal] shell me failed", "Error");
  });
});
