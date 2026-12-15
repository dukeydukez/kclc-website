// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ONLINE_PREF_EVENT } from "./presence";
import { FakeBroadcastChannel as FakeBus } from "@/test/fakeBroadcastChannel";
import { PREF_CHANNEL, PREF_STORAGE_KEY, announcePref, onPrefChange } from "./prefSync";

afterEach(() => {
  vi.unstubAllGlobals();
  FakeBus.open.clear();
  localStorage.clear();
});

describe("announcePref / onPrefChange", () => {
  it("tells this tab through the window event", () => {
    vi.stubGlobal("BroadcastChannel", FakeBus);
    const heard = vi.fn();
    window.addEventListener(ONLINE_PREF_EVENT, heard);
    announcePref(false);
    window.removeEventListener(ONLINE_PREF_EVENT, heard);
    expect((heard.mock.calls[0][0] as CustomEvent).detail).toEqual({ showOnline: false });
  });

  it("tells other tabs through a BroadcastChannel", () => {
    vi.stubGlobal("BroadcastChannel", FakeBus);
    const otherTab = new FakeBus(PREF_CHANNEL);
    const heard = vi.fn();
    otherTab.addEventListener("message", (e) => heard(e.data));
    announcePref(false);
    expect(heard).toHaveBeenCalledWith({ showOnline: false });
  });

  it("falls back to localStorage when BroadcastChannel is missing", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    announcePref(false);
    expect(JSON.parse(localStorage.getItem(PREF_STORAGE_KEY) ?? "{}")).toMatchObject({ showOnline: false });
  });

  it("hears the window event, another tab's broadcast and a storage write, and stops on cleanup", () => {
    vi.stubGlobal("BroadcastChannel", FakeBus);
    const cb = vi.fn();
    const stop = onPrefChange(cb);
    window.dispatchEvent(new CustomEvent(ONLINE_PREF_EVENT, { detail: { showOnline: false } }));
    new FakeBus(PREF_CHANNEL).postMessage({ showOnline: true });
    window.dispatchEvent(
      new StorageEvent("storage", { key: PREF_STORAGE_KEY, newValue: JSON.stringify({ showOnline: false, at: 1 }) }),
    );
    expect(cb.mock.calls).toEqual([[false], [true], [false]]);
    stop();
    new FakeBus(PREF_CHANNEL).postMessage({ showOnline: true });
    window.dispatchEvent(new CustomEvent(ONLINE_PREF_EVENT, { detail: { showOnline: true } }));
    expect(cb).toHaveBeenCalledTimes(3);
    expect([...FakeBus.open].filter((b) => b.name === PREF_CHANNEL)).toHaveLength(2);
  });

  it("ignores malformed messages and other storage keys", () => {
    vi.stubGlobal("BroadcastChannel", FakeBus);
    const cb = vi.fn();
    const stop = onPrefChange(cb);
    new FakeBus(PREF_CHANNEL).postMessage({ showOnline: "no" });
    window.dispatchEvent(new StorageEvent("storage", { key: "other", newValue: JSON.stringify({ showOnline: false }) }));
    window.dispatchEvent(new StorageEvent("storage", { key: PREF_STORAGE_KEY, newValue: "{not json" }));
    window.dispatchEvent(new StorageEvent("storage", { key: PREF_STORAGE_KEY, newValue: null }));
    stop();
    expect(cb).not.toHaveBeenCalled();
  });
});
