import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TARGET = "22222222-2222-4222-8222-222222222222";
const BASE = {
  status: "approved",
  church_role: "super_admin",
  mfa_required_from: null,
  details_answered_at: "2026-12-20T15:00:00Z",
  sensitive_member: false,
  viewing_as_id: TARGET,
  viewing_as_name: "Celine Robinson",
  viewing_as_role: "staff",
  viewing_as_ministries: ["Media"],
  viewing_as_mfa_enrolled: true,
  view_expires_at: "2026-12-27T18:30:00Z",
  view_lapsed: null,
};

let result: { data: unknown; error: unknown } = { data: [BASE], error: null };
vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: ADMIN } }, error: null }) },
    schema: () => ({ rpc: async () => result }),
  }),
}));
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

const { getPortalViewer } = await import("./viewer");

afterEach(() => {
  result = { data: [BASE], error: null };
  errorSpy.mockClear();
});

describe("getPortalViewer", () => {
  it("reads as the viewed person", async () => {
    expect(await getPortalViewer()).toMatchObject({ uid: TARGET, realUid: ADMIN, viewingAs: { firstName: "Celine" } });
  });

  it("an empty stored name still reads as the viewed person, never the admin", async () => {
    result = { data: [{ ...BASE, viewing_as_name: "" }], error: null };
    expect(await getPortalViewer()).toMatchObject({ uid: TARGET, realUid: ADMIN, viewingAs: { firstName: "this person" } });
  });

  it("a malformed field alongside a viewing_as_id fails closed and logs", async () => {
    for (const bad of [{ viewing_as_role: "pope" }, { status: "nonsense" }, { view_expires_at: null }]) {
      result = { data: [{ ...BASE, ...bad }], error: null };
      expect(await getPortalViewer()).toBeNull();
    }
    expect(errorSpy).toHaveBeenCalledWith("[portal] view state read failed", "view_state_malformed");
  });

  it("a read error fails closed", async () => {
    result = { data: null, error: { code: "42501" } };
    expect(await getPortalViewer()).toBeNull();
  });

  it("not viewing reads as the signed-in person", async () => {
    result = { data: [{ ...BASE, viewing_as_id: null, viewing_as_name: null, viewing_as_role: null, view_expires_at: null }], error: null };
    expect(await getPortalViewer()).toEqual({ uid: ADMIN, realUid: ADMIN, viewingAs: null });
  });
});
