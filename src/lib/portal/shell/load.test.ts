import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const requireAdmin = vi.fn();
vi.mock("@/lib/portal/admin/guard", () => ({
  requireAdmin: () => requireAdmin(),
  logFailure: (where: string, err: unknown) => console.error(`[portal admin] ${where} failed`, String(err)),
}));

const { loadIsAdmin } = await import("./load");
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  requireAdmin.mockReset();
  errorSpy.mockClear();
});

describe("loadIsAdmin", () => {
  it("is true only when portal.can_administer() admits the session", async () => {
    requireAdmin.mockResolvedValue({ uid: "u1" });
    expect(await loadIsAdmin()).toBe(true);
    requireAdmin.mockResolvedValue(null);
    expect(await loadIsAdmin()).toBe(false);
  });

  it("fails closed and logs when the lookup throws", async () => {
    requireAdmin.mockRejectedValue(new Error("boom"));
    expect(await loadIsAdmin()).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });
});
