// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanContent } from "@/lib/portal/plans/content";
import { type SaveDraft, type SaveOutcome, draftKey, useAutosave } from "./useAutosave";

const M = "22222222-2222-4222-8222-222222222222";
const U = "u1";
const KEY = draftKey(U, M);

type Deferred = { resolve: (r: SaveOutcome) => void };

/** A save whose calls stay in flight until the test resolves them. */
function pendingSave() {
  const calls: Deferred[] = [];
  const save = vi.fn<SaveDraft>(
    () =>
      new Promise<SaveOutcome>((resolve) => {
        calls.push({ resolve });
      }),
  );
  return { save, calls };
}

function setup(save: SaveDraft, revision = 3) {
  return renderHook(({ content }: { content: PlanContent }) => useAutosave({ userId: U, ministryId: M, revision, content, save }), {
    initialProps: { content: {} as PlanContent },
  });
}

const ok = (revision: number): SaveOutcome => ({ ok: true, revision, savedAt: "2026-12-20T15:00:00Z" });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useAutosave", () => {
  it("saves once, 1,500 ms after a burst of changes, with the latest content", async () => {
    const { save, calls } = pendingSave();
    const { rerender } = setup(save);
    rerender({ content: { leader: "A" } });
    act(() => vi.advanceTimersByTime(500));
    rerender({ content: { leader: "Ad" } });
    act(() => vi.advanceTimersByTime(500));
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_499));
    expect(save).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ ministryId: M, revision: 3, content: { leader: "Ada" } });
    await act(async () => calls[0].resolve(ok(4)));
  });

  it("writes every change to this device as { revision, content, at }", () => {
    const { save } = pendingSave();
    const { rerender } = setup(save);
    rerender({ content: { leader: "Ada" } });
    const copy = JSON.parse(localStorage.getItem(KEY) ?? "null");
    expect(copy).toMatchObject({ revision: 3, content: { leader: "Ada" } });
    expect(typeof copy.at).toBe("string");
  });

  it("queues exactly one more save for a change made during a save, at the new revision", async () => {
    const { save, calls } = pendingSave();
    const { rerender, result } = setup(save);
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_500));
    expect(result.current.state).toBe("saving");
    rerender({ content: { leader: "Ada M" } });
    act(() => vi.advanceTimersByTime(1_500));
    rerender({ content: { leader: "Ada Mensah" } });
    act(() => vi.advanceTimersByTime(1_500));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => calls[0].resolve(ok(4)));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ ministryId: M, revision: 4, content: { leader: "Ada Mensah" } });
    await act(async () => calls[1].resolve(ok(5)));
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe("saved");
  });

  it("keys the device copy by the signed-in person and the ministry", () => {
    const { save } = pendingSave();
    const { rerender } = setup(save);
    rerender({ content: { leader: "Ada" } });
    expect(KEY).toBe(`kclc-plan-draft:${U}:${M}`);
    expect(localStorage.getItem(KEY)).not.toBeNull();
    expect(localStorage.getItem(`kclc-plan-draft:${M}`)).toBeNull();
  });

  it("moves the device copy to the new revision when a save returns with typing still pending", async () => {
    const { save, calls } = pendingSave();
    const { rerender } = setup(save);
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_500));
    rerender({ content: { leader: "Ada Mensah" } });
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toMatchObject({ revision: 3, content: { leader: "Ada Mensah" } });
    await act(async () => calls[0].resolve(ok(4)));
    // The tab could close before the queued save lands: the copy must say 4, not 3.
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toMatchObject({ revision: 4, content: { leader: "Ada Mensah" } });
  });

  it("stops autosaving after a refusal flagged stop, and keeps the device copy", async () => {
    const { save, calls } = pendingSave();
    const { rerender, result } = setup(save);
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_500));
    await act(async () => calls[0].resolve({ ok: false, error: "This plan is Final. Ask the pastor if it needs to change.", stop: true }));
    expect(result.current.state).toBe("error");
    expect(result.current.error).toBe("This plan is Final. Ask the pastor if it needs to change.");
    rerender({ content: { leader: "Ada M" } });
    act(() => vi.advanceTimersByTime(5_000));
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null").content).toEqual({ leader: "Ada M" });
  });

  it("keeps the refusal copy, and none for a save that threw", async () => {
    const { save, calls } = pendingSave();
    const { rerender, result } = setup(save);
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_500));
    await act(async () => calls[0].resolve({ ok: false, error: "too long" }));
    expect(result.current.error).toBe("too long");
    save.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    rerender({ content: { leader: "Ada M" } });
    await act(async () => vi.advanceTimersByTime(1_500));
    expect(result.current.state).toBe("error");
    expect(result.current.error).toBeUndefined();
  });

  it("clears the device copy after a successful save", async () => {
    const { save, calls } = pendingSave();
    const { rerender, result } = setup(save);
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_500));
    await act(async () => calls[0].resolve(ok(4)));
    expect(result.current.state).toBe("saved");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("sets conflict, keeps the device copy and stops autosaving", async () => {
    const { save, calls } = pendingSave();
    const { rerender, result } = setup(save);
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_500));
    await act(async () => calls[0].resolve({ ok: false, error: "conflict", conflict: true }));
    expect(result.current.state).toBe("conflict");
    expect(localStorage.getItem(KEY)).not.toBeNull();
    rerender({ content: { leader: "Ada M" } });
    act(() => vi.advanceTimersByTime(5_000));
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null").content).toEqual({ leader: "Ada M" });
  });

  it("sets error and keeps the device copy", async () => {
    const { save, calls } = pendingSave();
    const { rerender, result } = setup(save);
    rerender({ content: { leader: "Ada" } });
    act(() => vi.advanceTimersByTime(1_500));
    await act(async () => calls[0].resolve({ ok: false, error: "nope" }));
    expect(result.current.state).toBe("error");
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  it("saves straight away when the page is hidden", async () => {
    const { save, calls } = pendingSave();
    const { rerender } = setup(save);
    rerender({ content: { leader: "Ada" } });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => calls[0].resolve(ok(4)));
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });

  it("flush saves pending changes and reports the revision the save returned", async () => {
    const { save, calls } = pendingSave();
    const { rerender, result } = setup(save);
    rerender({ content: { leader: "Ada" } });
    let flushed: Promise<unknown> = Promise.resolve();
    act(() => {
      flushed = result.current.flush();
    });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => calls[0].resolve(ok(4)));
    await expect(flushed).resolves.toEqual({ ok: true, revision: 4 });
  });

  it("never crashes when the browser refuses storage", () => {
    const { save } = pendingSave();
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceeded");
    });
    const { rerender } = setup(save);
    expect(() => rerender({ content: { leader: "Ada" } })).not.toThrow();
    spy.mockRestore();
  });
});
