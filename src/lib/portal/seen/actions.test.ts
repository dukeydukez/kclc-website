import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpc = vi.fn();
vi.mock("../supabase/server", () => ({
  createPortalServerClient: async () => ({ schema: () => ({ rpc }) }),
}));
const loadBadgeCount = vi.fn();
vi.mock("./load", () => ({ loadBadgeCount }));

const { markSeen, markAllSeen } = await import("./actions");

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  loadBadgeCount.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("markSeen with alerts on", () => {
  beforeEach(() => vi.stubEnv("PORTAL_PUSH_ENABLED", "true"));

  it("returns the badge read after the stamp", async () => {
    const order: string[] = [];
    rpc.mockImplementation(async () => {
      order.push("stamp");
      return { data: null, error: null };
    });
    loadBadgeCount.mockImplementation(async () => {
      order.push("badge");
      return 3;
    });
    expect(await markSeen("forum")).toEqual({ ok: true, badge: 3 });
    expect(order).toEqual(["stamp", "badge"]);
  });

  it("keeps ok: true when the badge read fails", async () => {
    loadBadgeCount.mockResolvedValue(null);
    expect(await markSeen("forum")).toEqual({ ok: true, badge: null });
  });

  it("markAllSeen returns the badge too", async () => {
    loadBadgeCount.mockResolvedValue(0);
    expect(await markAllSeen()).toEqual({ ok: true, badge: 0 });
  });

  it("reads no badge when the stamp fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await markSeen("forum")).toEqual({ ok: false, badge: null });
    expect(loadBadgeCount).not.toHaveBeenCalled();
  });
});

describe("markSeen with alerts off", () => {
  it("never reads the badge", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    expect(await markSeen("updates")).toEqual({ ok: true, badge: null });
    expect(await markAllSeen()).toEqual({ ok: true, badge: null });
    expect(loadBadgeCount).not.toHaveBeenCalled();
  });
});
