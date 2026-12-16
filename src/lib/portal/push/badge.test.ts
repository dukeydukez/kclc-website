import { describe, expect, it, vi } from "vitest";
import { BADGE_DISPLAY_MAX, applyBadge } from "./badge";

const nav = (over: Record<string, unknown> = {}) => {
  const set = vi.fn().mockResolvedValue(undefined);
  const clear = vi.fn().mockResolvedValue(undefined);
  return { set, clear, nav: { setAppBadge: set, clearAppBadge: clear, ...over } as unknown as Navigator };
};

describe("applyBadge", () => {
  it("caps the display at 99", () => {
    expect(BADGE_DISPLAY_MAX).toBe(99);
  });
  it("clears at 0", async () => {
    const n = nav();
    await applyBadge(0, n.nav);
    expect(n.clear).toHaveBeenCalledTimes(1);
    expect(n.set).not.toHaveBeenCalled();
  });
  it("sets a small count", async () => {
    const n = nav();
    await applyBadge(7, n.nav);
    expect(n.set).toHaveBeenCalledWith(7);
  });
  it("caps a large count at 99", async () => {
    const n = nav();
    await applyBadge(250, n.nav);
    expect(n.set).toHaveBeenCalledWith(99);
  });
  it("floors before deciding, so a fraction under 1 clears instead of setting 0", async () => {
    const n = nav();
    await applyBadge(0.5, n.nav);
    expect(n.clear).toHaveBeenCalledTimes(1);
    expect(n.set).not.toHaveBeenCalled();
    const m = nav();
    await applyBadge(3.9, m.nav);
    expect(m.set).toHaveBeenCalledWith(3);
  });
  it("does nothing for null", async () => {
    const n = nav();
    await applyBadge(null, n.nav);
    expect(n.set).not.toHaveBeenCalled();
    expect(n.clear).not.toHaveBeenCalled();
  });
  it("does nothing when the API is missing", async () => {
    await expect(applyBadge(5, {} as Navigator)).resolves.toBeUndefined();
    await expect(applyBadge(0, {} as Navigator)).resolves.toBeUndefined();
    await expect(applyBadge(5, undefined)).resolves.toBeUndefined();
  });
  it("swallows a rejection", async () => {
    const n = nav({ setAppBadge: vi.fn().mockRejectedValue(new Error("no")), clearAppBadge: vi.fn().mockRejectedValue(new Error("no")) });
    await expect(applyBadge(5, n.nav)).resolves.toBeUndefined();
    await expect(applyBadge(0, n.nav)).resolves.toBeUndefined();
  });
  it("swallows a synchronous throw", async () => {
    const n = nav({ setAppBadge: () => { throw new Error("boom"); } });
    await expect(applyBadge(5, n.nav)).resolves.toBeUndefined();
  });
});
