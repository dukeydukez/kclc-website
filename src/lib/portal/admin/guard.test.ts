import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getUser = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    schema: (name: string) => ({ rpc: (fn: string) => rpc(name, fn) }),
  }),
}));

const { requireAdmin, requireSuperAdmin } = await import("./guard");

const ME = "11111111-1111-4111-8111-111111111111";
// What each RPC answers for a content admin: can_administer yes, can_manage_people no.
let gates: Record<string, unknown> = {};

beforeEach(() => {
  gates = { can_administer: true, can_manage_people: false };
  getUser.mockReset().mockResolvedValue({ data: { user: { id: ME } }, error: null });
  rpc.mockReset().mockImplementation(async (_schema: string, fn: string) => ({ data: gates[fn] ?? null, error: null }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("requireSuperAdmin", () => {
  it("refuses a content admin, who still passes requireAdmin", async () => {
    expect(await requireSuperAdmin()).toBeNull();
    expect(await requireAdmin()).toMatchObject({ uid: ME });
  });

  it("asks portal.can_manage_people and returns the session for a super admin", async () => {
    gates = { can_administer: true, can_manage_people: true };
    expect(await requireSuperAdmin()).toMatchObject({ uid: ME });
    expect(rpc).toHaveBeenCalledWith("portal", "can_manage_people");
    expect(rpc).not.toHaveBeenCalledWith("portal", "can_administer");
  });

  it("fails closed when the gate errors or answers anything but true", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect(await requireSuperAdmin()).toBeNull();
    rpc.mockResolvedValue({ data: "true", error: null });
    expect(await requireSuperAdmin()).toBeNull();
  });

  it("refuses a signed-out caller without asking the database", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await requireSuperAdmin()).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
