// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const savePushSubscription = vi.hoisted(() => vi.fn());
const forgetPushDevice = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/push/actions", () => ({ savePushSubscription, forgetPushDevice }));

import { CARD_DISMISSED_KEY, DEVICE_ID_KEY, OPTED_IN_KEY } from "./browser";
import { PushOptInCard } from "./PushOptInCard";
import { IPHONE_TAB_UA, TEST_KEYS, TEST_VAPID_KEY, restorePushBrowser, stubPushBrowser } from "./testing";

const DEVICE_ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  localStorage.clear();
  savePushSubscription.mockReset();
  savePushSubscription.mockResolvedValue({ ok: true, deviceId: DEVICE_ID });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  restorePushBrowser();
  vi.restoreAllMocks();
});

const card = () => render(<PushOptInCard enabled vapidKey={TEST_VAPID_KEY} />);

describe("PushOptInCard", () => {
  it("guard: rendering never calls Notification.requestPermission or pushManager.subscribe", async () => {
    const env = stubPushBrowser();
    card();
    expect(await screen.findByRole("button", { name: "Turn on alerts" })).toBeTruthy();
    expect(screen.getByText("Get alerts on this device")).toBeTruthy();
    expect(env.requestPermission).not.toHaveBeenCalled();
    expect(env.subscribe).not.toHaveBeenCalled();
    expect(savePushSubscription).not.toHaveBeenCalled();
  });

  it("the tap asks, subscribes with the converted key, then saves", async () => {
    const env = stubPushBrowser();
    const order: string[] = [];
    env.requestPermission.mockImplementation(async () => {
      order.push("ask");
      env.state.permission = "granted";
      return "granted";
    });
    env.subscribe.mockImplementation(async () => {
      order.push("subscribe");
      env.state.subscription = env.created;
      return env.created;
    });
    savePushSubscription.mockImplementation(async () => {
      order.push("save");
      return { ok: true, deviceId: DEVICE_ID };
    });
    card();
    fireEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    await waitFor(() => expect(savePushSubscription).toHaveBeenCalled());
    expect(order).toEqual(["ask", "subscribe", "save"]);
    const options = (env.subscribe.mock.calls[0] as unknown[])[0] as { userVisibleOnly: boolean; applicationServerKey: Uint8Array };
    expect(options.userVisibleOnly).toBe(true);
    expect(options.applicationServerKey).toBeInstanceOf(Uint8Array);
    expect(Array.from(options.applicationServerKey)).toEqual(new Array(65).fill(4));
    expect(savePushSubscription).toHaveBeenCalledWith({ endpoint: env.created.endpoint, keys: TEST_KEYS });
    await waitFor(() => expect(screen.queryByText("Get alerts on this device")).toBeNull());
    expect(localStorage.getItem(OPTED_IN_KEY)).toBe("1");
    expect(localStorage.getItem(DEVICE_ID_KEY)).toBe(DEVICE_ID);
  });

  it("a tap before the device check finishes still subscribes: it waits for the registration after asking", async () => {
    const env = stubPushBrowser();
    // The mount's check finds no worker yet (still registering); by the tap it's there.
    const found = await env.getRegistration();
    env.getRegistration.mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator.serviceWorker, "ready", { value: Promise.resolve(undefined), configurable: true });
    card();
    fireEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    await waitFor(() => expect(savePushSubscription).toHaveBeenCalled());
    expect(env.subscribe).toHaveBeenCalledTimes(1);
    expect(found).toBeTruthy();
    expect(env.requestPermission.mock.invocationCallOrder[0]).toBeLessThan(env.getRegistration.mock.invocationCallOrder.at(-1)!);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("permission denied shows the denied help and calls nothing else", async () => {
    const env = stubPushBrowser({ answer: "denied" });
    card();
    fireEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    expect(await screen.findByText(/Alerts are blocked/)).toBeTruthy();
    expect(env.subscribe).not.toHaveBeenCalled();
    expect(savePushSubscription).not.toHaveBeenCalled();
  });

  it("unsubscribes again and shows the copy when the save is refused", async () => {
    const env = stubPushBrowser();
    savePushSubscription.mockResolvedValue({ ok: false, error: "You have 10 devices with alerts. Remove one first." });
    card();
    fireEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    expect((await screen.findByRole("alert")).textContent).toContain("10 devices");
    expect(env.created.unsubscribe).toHaveBeenCalled();
    expect(localStorage.getItem(OPTED_IN_KEY)).toBeNull();
  });

  it("“Not now” hides it, and a re-render within 30 days stays hidden", async () => {
    stubPushBrowser();
    const first = card();
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(screen.queryByText("Get alerts on this device")).toBeNull();
    expect(Number(localStorage.getItem(CARD_DISMISSED_KEY))).toBeGreaterThan(0);
    first.unmount();
    card();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.queryByText("Get alerts on this device")).toBeNull();
  });

  it("comes back after 30 days", async () => {
    stubPushBrowser();
    localStorage.setItem(CARD_DISMISSED_KEY, String(Date.now() - 31 * 24 * 60 * 60 * 1000));
    card();
    expect(await screen.findByText("Get alerts on this device")).toBeTruthy();
  });

  it("the Safari-tab iPhone context renders the guide", async () => {
    stubPushBrowser({ userAgent: IPHONE_TAB_UA, maxTouchPoints: 5 });
    card();
    expect(await screen.findByText(/Tap the Share button/)).toBeTruthy();
    expect(screen.getByText("Alerts need iOS 16.4 or later (check in Settings > General > About).")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn on alerts" })).toBeNull();
  });

  it("a subscribed device never sees the card", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    card();
    await waitFor(() => expect(env.getSubscription).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByText("Get alerts on this device")).toBeNull();
  });

  it("offers “Turn alerts back on” when this device opted in before and its subscription is gone", async () => {
    stubPushBrowser({ permission: "granted" });
    localStorage.setItem(OPTED_IN_KEY, "1");
    card();
    expect(await screen.findByRole("button", { name: "Turn alerts back on" })).toBeTruthy();
    expect(
      screen.getByText("Alerts stopped on this device. Turn them back on to keep hearing about your events and replies."),
    ).toBeTruthy();
    expect(screen.queryByText("Know when your event is approved or someone replies to you.")).toBeNull();
  });

  it("ready and lost both carry the quiet line in subtext grey", () => {
    for (const state of ["ready", "lost"] as const) {
      render(<PushOptInCard enabled vapidKey={TEST_VAPID_KEY} preview={state} />);
      const quiet = screen.getByText("Alerts stay quiet during Sunday service and overnight, and never show what was written.");
      expect(quiet.className).toMatch(/\btext-subtext\b/);
      cleanup();
    }
  });

  it("the iPhone guide sits “Not now” closer than the ready card's button row, keeping the 44px target", () => {
    render(<PushOptInCard enabled vapidKey={TEST_VAPID_KEY} preview="ios-add-to-home-screen" />);
    const guideRow = screen.getByRole("button", { name: "Not now" }).parentElement!;
    expect(guideRow.className).toMatch(/\bmt-1\b/);
    expect(screen.getByRole("button", { name: "Not now" }).className).toMatch(/\bmin-h-11\b/);
    cleanup();
    render(<PushOptInCard enabled vapidKey={TEST_VAPID_KEY} preview="ready" />);
    expect(screen.getByRole("button", { name: "Not now" }).parentElement!.className).toMatch(/\bmt-4\b/);
  });

  it("a save that throws shows the generic copy", async () => {
    stubPushBrowser({ permission: "granted" });
    savePushSubscription.mockRejectedValue(new Error("network"));
    card();
    fireEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    expect((await screen.findByRole("alert")).textContent).toBe("We couldn’t do that. Try again.");
  });

  it("a permission reset to default clears the stale flag and offers the first-time button", async () => {
    stubPushBrowser({ permission: "default" });
    localStorage.setItem(OPTED_IN_KEY, "1");
    card();
    expect(await screen.findByRole("button", { name: "Turn on alerts" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn alerts back on" })).toBeNull();
    expect(localStorage.getItem(OPTED_IN_KEY)).toBeNull();
  });

  it("renders nothing and touches nothing with the feature off", async () => {
    const env = stubPushBrowser();
    const { container } = render(<PushOptInCard enabled={false} vapidKey={TEST_VAPID_KEY} />);
    await act(async () => undefined);
    expect(container.innerHTML).toBe("");
    expect(env.getRegistration).not.toHaveBeenCalled();
  });

  it("a preview state never reads the browser", async () => {
    const env = stubPushBrowser();
    render(<PushOptInCard enabled vapidKey={TEST_VAPID_KEY} preview="ready" />);
    fireEvent.click(screen.getByRole("button", { name: "Turn on alerts" }));
    await act(async () => undefined);
    expect(env.getRegistration).not.toHaveBeenCalled();
    expect(env.requestPermission).not.toHaveBeenCalled();
  });
});
