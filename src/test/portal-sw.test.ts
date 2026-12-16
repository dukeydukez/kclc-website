import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const SOURCE = readFileSync(path.join(process.cwd(), "public/portal-sw.js"), "utf8");
const ORIGIN = "https://kclcministries.org";

type Listener = (event: Record<string, unknown>) => void;
type FakeClient = { url: string; focus: ReturnType<typeof vi.fn>; navigate: ReturnType<typeof vi.fn> };

function load(options: { badgeApi?: "both" | "none" | "rejects"; windows?: FakeClient[] } = {}) {
  const listeners = new Map<string, Listener>();
  const showNotification = vi.fn(async (_title: string, _options: Record<string, unknown>) => undefined);
  const setAppBadge = vi.fn(async () => {
    if (options.badgeApi === "rejects") throw new Error("denied");
  });
  const clearAppBadge = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => null);
  const matchAll = vi.fn(async () => options.windows ?? []);
  const self = {
    addEventListener: (name: string, fn: Listener) => listeners.set(name, fn),
    registration: { showNotification },
    navigator: options.badgeApi === "none" ? {} : { setAppBadge, clearAppBadge },
    clients: { matchAll, openWindow, claim: vi.fn(async () => undefined) },
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(),
  };
  vm.runInNewContext(SOURCE, { self, URL, JSON, Promise, Math, Number, String, Object }, { filename: "portal-sw.js" });

  async function push(data: string | null) {
    const waits: Promise<unknown>[] = [];
    listeners.get("push")!({
      data: data === null ? null : { text: () => data },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    await Promise.all(waits);
    return waits.length;
  }
  async function click(url: unknown) {
    const waits: Promise<unknown>[] = [];
    const close = vi.fn();
    listeners.get("notificationclick")!({
      notification: { close, data: { url } },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    await Promise.all(waits);
    return close;
  }
  return { self, listeners, showNotification, setAppBadge, clearAppBadge, openWindow, matchAll, push, click };
}

const good = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, title: "New update in KCLC Staff", body: "Open the app to read it.", url: "/portal/updates#post-1", badge: 3, tag: "updates:1", ...extra });

describe("portal-sw push", () => {
  it("shows a good payload with its title, body, tag and url", async () => {
    const w = load();
    await w.push(good());
    const [title, opts] = w.showNotification.mock.calls[0];
    expect(title).toBe("New update in KCLC Staff");
    expect(opts).toMatchObject({ body: "Open the app to read it.", tag: "updates:1", data: { url: "/portal/updates#post-1" } });
  });

  it("uses the fixed icon and badge images", async () => {
    const w = load();
    await w.push(good());
    expect(w.showNotification.mock.calls[0][1]).toMatchObject({
      icon: "/staff-app/icon-192.png",
      badge: "/staff-app/badge-96.png",
    });
  });

  it.each([
    ["malformed JSON", "{not json"],
    ["an empty string", ""],
    ["no title", JSON.stringify({ body: "x", url: "/portal" })],
    ["a non-object", "42"],
    ["null JSON", "null"],
  ])("shows the fallback for %s", async (_name, data) => {
    const w = load();
    await w.push(data);
    expect(w.showNotification).toHaveBeenCalledTimes(1);
    const [title, opts] = w.showNotification.mock.calls[0];
    expect(title).toBe("KCLC Staff");
    expect(opts).toMatchObject({ body: "Open the app to see what\u2019s new.", tag: "portal", data: { url: "/portal" } });
  });

  it("shows the fallback for a push with no data at all", async () => {
    const w = load();
    await w.push(null);
    expect(w.showNotification).toHaveBeenCalledTimes(1);
    expect(w.showNotification.mock.calls[0][0]).toBe("KCLC Staff");
  });

  it("caps the badge at 99, clears at 0, and survives a missing or rejecting badge API", async () => {
    const a = load();
    await a.push(good({ badge: 250 }));
    expect(a.setAppBadge).toHaveBeenCalledWith(99);
    const b = load();
    await b.push(good({ badge: 0 }));
    expect(b.clearAppBadge).toHaveBeenCalledTimes(1);
    const c = load({ badgeApi: "none" });
    await c.push(good());
    expect(c.showNotification).toHaveBeenCalledTimes(1);
    const d = load({ badgeApi: "rejects" });
    await d.push(good());
    expect(d.showNotification).toHaveBeenCalledTimes(1);
  });

  it("gives pushes for different links different tags", async () => {
    const w = load();
    await w.push(good({ tag: "forum_replies:aaa" }));
    await w.push(good({ tag: "forum_replies:bbb" }));
    const tags = w.showNotification.mock.calls.map((c) => c[1].tag);
    expect(new Set(tags).size).toBe(2);
  });

  it("registers install and activate handlers", async () => {
    const w = load();
    w.listeners.get("install")!({});
    expect(w.self.skipWaiting).toHaveBeenCalled();
    const waits: Promise<unknown>[] = [];
    w.listeners.get("activate")!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    expect(w.self.clients.claim).toHaveBeenCalled();
  });
});

describe("portal-sw notificationclick", () => {
  it.each([
    "https://evil.com",
    "//evil.com",
    "/portalx",
    "/portal-sw.js",
    "/portalx/../../x",
    undefined,
    5,
  ])(
    "opens /portal instead of %s",
    async (url) => {
      const w = load();
      const close = await w.click(url);
      expect(close).toHaveBeenCalled();
      expect(w.openWindow).toHaveBeenCalledWith("/portal");
    },
  );

  // Open-redirect shapes the URL parser already folds back into /portal.
  it.each(["/\\evil.com", "javascript:alert(1)", "data:text/html,x", "/portal/%2e%2e/x", "/portal\\..\\..\\x"])(
    "guard: opens /portal instead of %s",
    async (url) => {
      const w = load();
      await w.click(url);
      expect(w.openWindow).toHaveBeenCalledWith("/portal");
    },
  );

  it.each(["/portal", "/portal/forum/abc", "/portal/updates?x=1"])("lets %s through", async (url) => {
    const w = load();
    await w.click(url);
    expect(w.openWindow).toHaveBeenCalledWith(url);
  });

  it("focuses and navigates an open portal window", async () => {
    const client: FakeClient = { url: `${ORIGIN}/portal/files`, focus: vi.fn(async () => undefined), navigate: vi.fn(async () => undefined) };
    const other: FakeClient = { url: `${ORIGIN}/about`, focus: vi.fn(), navigate: vi.fn() };
    const w = load({ windows: [other, client] });
    await w.click("/portal/forum/abc");
    expect(client.focus).toHaveBeenCalled();
    expect(client.navigate).toHaveBeenCalledWith("/portal/forum/abc");
    expect(other.focus).not.toHaveBeenCalled();
    expect(w.openWindow).not.toHaveBeenCalled();
  });

  it("falls back to openWindow with the same url when navigate rejects", async () => {
    const client: FakeClient = {
      url: `${ORIGIN}/portal`,
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(async () => {
        throw new Error("nope");
      }),
    };
    const w = load({ windows: [client] });
    await w.click("/portal/forum/abc");
    expect(w.openWindow).toHaveBeenCalledWith("/portal/forum/abc");
  });
});

describe("portal-sw notificationclick when focus fails", () => {
  it("still navigates the open window when focus rejects", async () => {
    const client: FakeClient = {
      url: `${ORIGIN}/portal`,
      focus: vi.fn(async () => {
        throw new Error("not allowed");
      }),
      navigate: vi.fn(async () => undefined),
    };
    const w = load({ windows: [client] });
    await w.click("/portal/forum/abc");
    expect(client.navigate).toHaveBeenCalledWith("/portal/forum/abc");
    expect(w.openWindow).not.toHaveBeenCalled();
  });

  it("opens a window when focus and navigate both reject", async () => {
    const client: FakeClient = {
      url: `${ORIGIN}/portal`,
      focus: vi.fn(async () => {
        throw new Error("not allowed");
      }),
      navigate: vi.fn(async () => {
        throw new Error("nope");
      }),
    };
    const w = load({ windows: [client] });
    await w.click("/portal/forum/abc");
    expect(w.openWindow).toHaveBeenCalledWith("/portal/forum/abc");
  });
});

describe("portal-sw guard", () => {
  it("has no fetch listener and never mentions caches or importScripts", () => {
    expect(SOURCE).not.toMatch(/addEventListener\(\s*["']fetch["']/);
    expect(SOURCE).not.toMatch(/\bcaches\b/);
    expect(SOURCE).not.toMatch(/importScripts/);
    expect(SOURCE).not.toMatch(/console\./);
  });
});
