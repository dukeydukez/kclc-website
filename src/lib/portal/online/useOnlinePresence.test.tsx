// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_UNTRACK_MS, ONLINE_PREF_EVENT } from "./presence";
import { useOnlinePresence } from "./useOnlinePresence";

type Status = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT" | "CLOSED";

/** A stand-in Realtime channel: the test drives its status and presence state. */
function fakeChannel() {
  let onStatus: ((s: Status) => void) | undefined;
  let onSync: (() => void) | undefined;
  let state: Record<string, unknown[]> = {};
  const channel = {
    on: vi.fn((_type: string, filter: { event: string }, cb: () => void) => {
      if (filter.event === "sync") onSync = cb;
      return channel;
    }),
    subscribe: vi.fn((cb: (s: Status) => void) => {
      onStatus = cb;
      return channel;
    }),
    track: vi.fn(async () => "ok"),
    untrack: vi.fn(async () => "ok"),
    presenceState: vi.fn(() => state),
  };
  return {
    channel,
    status: (s: Status) => act(() => onStatus?.(s)),
    sync: (next: Record<string, unknown[]>) =>
      act(() => {
        state = next;
        onSync?.();
      }),
  };
}

function fakeClient(channel: ReturnType<typeof fakeChannel>["channel"]) {
  const client = {
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(async () => "ok"),
    realtime: { setAuth: vi.fn(async () => {}) },
  };
  return { client, typed: client as unknown as SupabaseClient };
}

let visibility: DocumentVisibilityState = "visible";
const setVisibility = (v: DocumentVisibilityState) =>
  act(() => {
    visibility = v;
    document.dispatchEvent(new Event("visibilitychange"));
  });
const setPref = (showOnline: boolean) =>
  act(() => {
    window.dispatchEvent(new CustomEvent(ONLINE_PREF_EVENT, { detail: { showOnline } }));
  });
/** Lets the async setAuth() settle so the channel is created and subscribed. */
const settle = () => act(async () => {});

const ME = { id: "me", showOnline: true };

beforeEach(() => {
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function mount(opts: { me?: typeof ME | null; canSee?: boolean } = {}) {
  const fake = fakeChannel();
  const { client, typed } = fakeClient(fake.channel);
  const me = opts.me === undefined ? ME : opts.me;
  const hook = renderHook(() => useOnlinePresence({ me, canSee: opts.canSee ?? true, client: typed }));
  await settle();
  return { ...fake, client, hook };
}

describe("useOnlinePresence", () => {
  it("joins portal:online privately keyed by the profile id", async () => {
    const { client } = await mount();
    expect(client.realtime.setAuth).toHaveBeenCalledTimes(1);
    expect(client.channel).toHaveBeenCalledWith("portal:online", { config: { private: true, presence: { key: "me" } } });
  });

  it("tracks once subscribed when showOnline is true", async () => {
    const { channel, status } = await mount();
    expect(channel.track).not.toHaveBeenCalled();
    status("SUBSCRIBED");
    expect(channel.track).toHaveBeenCalledTimes(1);
    const [payload] = channel.track.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(Object.keys(payload)).toEqual(["at"]);
    expect(typeof payload.at).toBe("number");
  });

  it("never tracks when showOnline is false", async () => {
    const { channel, status } = await mount({ me: { id: "me", showOnline: false } });
    status("SUBSCRIBED");
    setVisibility("hidden");
    setVisibility("visible");
    expect(channel.track).not.toHaveBeenCalled();
  });

  it("returns null for non-admins even when presence state arrives", async () => {
    const { hook, status, sync } = await mount({ canSee: false });
    status("SUBSCRIBED");
    sync({ me: [{}], a: [{}], b: [{}] });
    expect(hook.result.current).toBeNull();
  });

  it("returns online ids for admins on sync, excluding self", async () => {
    const { hook, status, sync } = await mount();
    expect(hook.result.current).toEqual(new Set());
    status("SUBSCRIBED");
    sync({ me: [{}], a: [{}], b: [{}, {}] });
    expect(hook.result.current).toEqual(new Set(["a", "b"]));
  });

  it("untracks after 10 minutes hidden and tracks again when visible", async () => {
    vi.useFakeTimers();
    const { channel, status } = await mount();
    status("SUBSCRIBED");
    expect(channel.track).toHaveBeenCalledTimes(1);
    setVisibility("hidden");
    act(() => vi.advanceTimersByTime(HIDDEN_UNTRACK_MS - 1));
    expect(channel.untrack).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(channel.untrack).toHaveBeenCalledTimes(1);
    setVisibility("visible");
    expect(channel.track).toHaveBeenCalledTimes(2);
  });

  it("stays tracked when the tab comes back before 10 minutes", async () => {
    vi.useFakeTimers();
    const { channel, status } = await mount();
    status("SUBSCRIBED");
    setVisibility("hidden");
    act(() => vi.advanceTimersByTime(HIDDEN_UNTRACK_MS - 1));
    setVisibility("visible");
    act(() => vi.advanceTimersByTime(HIDDEN_UNTRACK_MS));
    expect(channel.untrack).not.toHaveBeenCalled();
    expect(channel.track).toHaveBeenCalledTimes(1);
  });

  it("untracks immediately when the preference event turns it off, tracks when on", async () => {
    const { channel, status } = await mount();
    status("SUBSCRIBED");
    expect(channel.track).toHaveBeenCalledTimes(1);
    setPref(false);
    expect(channel.untrack).toHaveBeenCalledTimes(1);
    setPref(true);
    expect(channel.track).toHaveBeenCalledTimes(2);
  });

  it("tracks again after a rejoin", async () => {
    const { channel, status } = await mount();
    status("SUBSCRIBED");
    status("CHANNEL_ERROR");
    status("SUBSCRIBED");
    expect(channel.track).toHaveBeenCalledTimes(2);
  });

  it("stays quiet on CHANNEL_ERROR and TIMED_OUT", async () => {
    const admin = await mount();
    admin.status("SUBSCRIBED");
    admin.sync({ a: [{}] });
    expect(() => admin.status("CHANNEL_ERROR")).not.toThrow();
    expect(admin.hook.result.current).toEqual(new Set());
    expect(() => admin.status("TIMED_OUT")).not.toThrow();
    expect(admin.hook.result.current).toEqual(new Set());

    const staff = await mount({ canSee: false });
    expect(() => staff.status("TIMED_OUT")).not.toThrow();
    expect(() => staff.status("CHANNEL_ERROR")).not.toThrow();
    expect(staff.hook.result.current).toBeNull();
  });

  it("stays quiet when Realtime auth or track fails", async () => {
    const fake = fakeChannel();
    fake.channel.track.mockRejectedValue(new Error("socket"));
    const { client, typed } = fakeClient(fake.channel);
    client.realtime.setAuth.mockRejectedValueOnce(new Error("no session"));
    const hook = renderHook(() => useOnlinePresence({ me: ME, canSee: true, client: typed }));
    await settle();
    expect(client.channel).not.toHaveBeenCalled();
    expect(hook.result.current).toEqual(new Set());
  });

  it("does nothing when me is null", async () => {
    const { client, hook } = await mount({ me: null });
    expect(client.realtime.setAuth).not.toHaveBeenCalled();
    expect(client.channel).not.toHaveBeenCalled();
    expect(hook.result.current).toBeNull();
  });

  it("removes the channel on unmount", async () => {
    const { client, channel, hook } = await mount();
    hook.unmount();
    expect(client.removeChannel).toHaveBeenCalledWith(channel);
  });
});
