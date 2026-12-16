// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PushSettings } from "@/lib/portal/push/load";

const actions = vi.hoisted(() => ({
  savePushSubscription: vi.fn(),
  forgetPushDevice: vi.fn(),
  removePushDevice: vi.fn(),
  setPushPref: vi.fn(),
  sendTestPush: vi.fn(),
}));
vi.mock("@/lib/portal/push/actions", () => actions);
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { DEVICE_ID_KEY, OPTED_IN_KEY } from "./browser";
import { PushSettingsSection } from "./PushSettingsSection";
import { TEST_KEYS, TEST_VAPID_KEY, restorePushBrowser, stubPushBrowser } from "./testing";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function settings(overrides: Partial<PushSettings> = {}): PushSettings {
  return {
    kind: "ok",
    enabled: true,
    prefs: { updates: true, forum_replies: true, event_decisions: true, plan_reviews: true, admin_signups: true, birthdays: false },
    devices: [
      { id: ME, label: "iPhone", createdAt: "2026-12-01T15:00:00Z", lastSeenAt: "2026-12-16T15:00:00Z" },
      { id: OTHER, label: "Mac", createdAt: "2026-11-20T15:00:00Z", lastSeenAt: "2026-12-10T15:00:00Z" },
    ],
    isSuperAdmin: false,
    vapidKey: TEST_VAPID_KEY,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  for (const fn of Object.values(actions)) fn.mockReset();
  refresh.mockReset();
  actions.setPushPref.mockResolvedValue({ ok: true });
  actions.removePushDevice.mockResolvedValue({ ok: true });
  actions.forgetPushDevice.mockResolvedValue({ ok: true });
  actions.sendTestPush.mockResolvedValue({ ok: true, message: "Sent. Look for it in a few seconds." });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  restorePushBrowser();
  vi.restoreAllMocks();
});

describe("PushSettingsSection: each state", () => {
  it.each([
    ["ios-add-to-home-screen", /Tap the Share button/],
    ["ios-needs-update", /Alerts need iOS 16\.4 or later\. You’ll keep getting email\./],
    ["unsupported", /This browser can’t show alerts\./],
    ["denied", /Alerts are blocked.*then refresh the page\./],
  ] as const)("%s renders its copy", (state, copy) => {
    render(<PushSettingsSection settings={settings()} preview={state} />);
    expect(screen.getByText(copy)).toBeTruthy();
  });

  it("ready and lost show the right button", () => {
    render(<PushSettingsSection settings={settings()} preview="ready" />);
    expect(screen.getByRole("button", { name: "Turn on alerts" })).toBeTruthy();
    cleanup();
    render(<PushSettingsSection settings={settings()} preview="lost" />);
    expect(screen.getByRole("button", { name: "Turn alerts back on" })).toBeTruthy();
    expect(
      screen.getByText("Alerts stopped on this device. Turn them back on to keep hearing about your events and replies."),
    ).toBeTruthy();
  });

  it("ready and lost carry the quiet line in subtext grey, said once", () => {
    for (const state of ["ready", "lost"] as const) {
      render(<PushSettingsSection settings={settings()} preview={state} />);
      const quiet = screen.getByText("Alerts stay quiet during Sunday service and overnight, and never show what was written.");
      expect(quiet.className).toMatch(/\btext-subtext\b/);
      expect(document.body.textContent?.match(/never show what was written/g)).toHaveLength(1);
      cleanup();
    }
  });

  it("Remove buttons name their device in visible text, in burgundy like Turn off", () => {
    render(<PushSettingsSection settings={settings()} preview="subscribed" />);
    const removes = screen.getAllByRole("button", { name: /^Remove/ });
    const visible = removes.map((b) => Array.from(b.childNodes).filter((n) => !(n instanceof HTMLElement && n.classList.contains("sr-only"))).map((n) => n.textContent).join(""));
    expect(visible).toEqual(settings().devices.map((d) => `Remove ${d.label}`));
    const off = screen.getByRole("button", { name: "Turn off on this device" });
    for (const b of [...removes, off]) expect(b.className).toMatch(/\btext-burgundy\b/);
  });

  it("guard: every switch, Remove and Turn off shows a visible focus ring and stays 44 px", () => {
    render(<PushSettingsSection settings={settings()} preview="subscribed" />);
    const controls = [
      ...screen.getAllByRole("switch"),
      ...screen.getAllByRole("button", { name: /^Remove/ }),
      screen.getByRole("button", { name: "Turn off on this device" }),
    ];
    for (const c of controls) {
      expect(c.className).toMatch(/\bfocus-visible:outline-2\b/);
      expect(c.className).toMatch(/\bfocus-visible:outline-offset-2\b/);
      expect(c.className).toMatch(/\bfocus-visible:outline-navy\b/);
      expect(c.className).toMatch(/\bmin-h-11\b/);
      expect(c.getAttribute("tabindex")).not.toBe("-1");
    }
  });

  it("guard: the switch and its thumb animate only transform, and not at all with reduced motion", () => {
    const { container } = render(<PushSettingsSection settings={settings()} preview="subscribed" />);
    expect(container.innerHTML).not.toMatch(/transition-all/);
    const moving = Array.from(container.querySelectorAll("[class*='transition']"));
    expect(moving.length).toBeGreaterThan(0);
    for (const el of moving) {
      expect(el.getAttribute("class")).toMatch(/\btransition-(transform|opacity)\b/);
      expect(el.getAttribute("class")).toMatch(/\bmotion-reduce:transition-none\b/);
    }
  });

  it("guard: the off track is the line grey #7C7D8F: track 4.1:1 on the white card, white thumb 4.1:1 on the track", () => {
    render(<PushSettingsSection settings={settings()} preview="subscribed" />);
    const off = screen.getByRole("switch", { name: "Staff birthdays" });
    expect(off.getAttribute("aria-checked")).toBe("false");
    expect((off.firstElementChild as HTMLElement).className).toMatch(/\bbg-line\b/);
  });

  it("subscribed shows switches, the quiet-hours line, the test button and the devices", () => {
    render(<PushSettingsSection settings={settings()} preview="subscribed" />);
    expect(screen.getAllByRole("switch")).toHaveLength(5);
    expect(screen.getByText("Alerts wait from 9 p.m. to 7 a.m., and on Sundays from 9 a.m. to 1 p.m., then arrive together.")).toBeTruthy();
    expect(screen.getByText("Alerts you on the morning of a staff birthday. Names show in the portal, never on your lock screen.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send me a test" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn off on this device" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(2);
    expect(screen.getByText("This device")).toBeTruthy();
  });

  it("the admin switch shows only to super admins", () => {
    render(<PushSettingsSection settings={settings()} preview="subscribed" />);
    expect(screen.queryByRole("switch", { name: /sign-up/i })).toBeNull();
    cleanup();
    render(<PushSettingsSection settings={settings({ isSuperAdmin: true })} preview="subscribed" />);
    expect(screen.getByRole("switch", { name: /sign-up/i })).toBeTruthy();
    expect(screen.getAllByRole("switch")).toHaveLength(6);
  });

  it("renders nothing with the feature off", () => {
    const { container } = render(<PushSettingsSection settings={settings({ enabled: false })} preview="subscribed" />);
    expect(container.innerHTML).toBe("");
  });
});

describe("PushSettingsSection: live", () => {
  async function subscribed(overrides: Partial<PushSettings> = {}) {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    localStorage.setItem(OPTED_IN_KEY, "1");
    localStorage.setItem(DEVICE_ID_KEY, ME);
    render(<PushSettingsSection settings={settings(overrides)} />);
    await screen.findByRole("button", { name: "Send me a test" });
    return env;
  }

  it("toggling a switch calls setPushPref with its category", async () => {
    await subscribed();
    fireEvent.click(screen.getByRole("switch", { name: /Staff birthdays/ }));
    await waitFor(() => expect(actions.setPushPref).toHaveBeenCalledWith({ category: "birthdays", on: true }));
    expect(screen.getByRole("switch", { name: /Staff birthdays/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("puts a switch back and says why when the save fails", async () => {
    await subscribed();
    actions.setPushPref.mockResolvedValue({ ok: false, error: "We couldn’t do that. Try again." });
    fireEvent.click(screen.getByRole("switch", { name: /New updates/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("We couldn’t do that");
    expect(screen.getByRole("switch", { name: /New updates/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("“Remove” calls removePushDevice and drops the row", async () => {
    await subscribed();
    fireEvent.click(screen.getByRole("button", { name: /^Remove Mac/ }));
    await waitFor(() => expect(actions.removePushDevice).toHaveBeenCalledWith({ id: OTHER }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Remove Mac/ })).toBeNull());
  });

  it("removing this device also unsubscribes it here", async () => {
    const env = await subscribed();
    const live = env.state.subscription;
    fireEvent.click(screen.getByRole("button", { name: /^Remove iPhone/ }));
    await waitFor(() => expect(live?.unsubscribe).toHaveBeenCalled());
    expect(localStorage.getItem(OPTED_IN_KEY)).toBeNull();
  });

  it("a switch whose action throws shows the generic copy", async () => {
    await subscribed();
    actions.setPushPref.mockRejectedValue(new Error("network"));
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect((await screen.findByRole("alert")).textContent).toBe("We couldn’t do that. Try again.");
  });

  it("“Send me a test” confirms on success", async () => {
    await subscribed();
    fireEvent.click(screen.getByRole("button", { name: "Send me a test" }));
    expect(await screen.findByText("Sent. Look for it in a few seconds.")).toBeTruthy();
  });

  it("shows the 54000 copy at the limit", async () => {
    await subscribed();
    actions.sendTestPush.mockResolvedValue({ ok: false, error: "You’ve sent three tests this hour. Try again later." });
    fireEvent.click(screen.getByRole("button", { name: "Send me a test" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You’ve sent three tests this hour. Try again later.");
  });

  it("“Turn off on this device” forgets, then unsubscribes, then clears the flag", async () => {
    const env = await subscribed();
    const live = env.state.subscription;
    const order: string[] = [];
    actions.forgetPushDevice.mockImplementation(async () => {
      order.push("forget");
      return { ok: true };
    });
    live?.unsubscribe.mockImplementation(async () => {
      order.push("unsubscribe");
      if (env.state.subscription === live) env.state.subscription = null;
      return true;
    });
    fireEvent.click(screen.getByRole("button", { name: "Turn off on this device" }));
    await waitFor(() => expect(order).toEqual(["forget", "unsubscribe"]));
    expect(actions.forgetPushDevice).toHaveBeenCalledWith({ endpoint: live?.endpoint, keys: TEST_KEYS });
    expect(localStorage.getItem(OPTED_IN_KEY)).toBeNull();
    expect(await screen.findByRole("button", { name: "Turn on alerts" })).toBeTruthy();
  });

  it("after turning on here, refreshes and shows the new row marked as this device", async () => {
    stubPushBrowser({ permission: "default" });
    const NEW = "33333333-3333-4333-8333-333333333333";
    actions.savePushSubscription.mockResolvedValue({ ok: true, deviceId: NEW });
    const view = render(<PushSettingsSection settings={settings({ devices: [] })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // The server's fresh read arrives as new props after router.refresh().
    const fresh = settings({
      devices: [{ id: NEW, label: "Windows", createdAt: "2026-12-16T15:00:00Z", lastSeenAt: "2026-12-16T15:00:00Z" }],
    });
    view.rerender(<PushSettingsSection settings={fresh} />);
    expect(await screen.findByRole("button", { name: /^Remove Windows/ })).toBeTruthy();
    expect(screen.getByText("This device")).toBeTruthy();
  });

  it("refreshes after turning off here", async () => {
    await subscribed();
    fireEvent.click(screen.getByRole("button", { name: "Turn off on this device" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("preview toggles never call an action", async () => {
    render(<PushSettingsSection settings={settings()} preview="subscribed" />);
    fireEvent.click(screen.getByRole("switch", { name: /Staff birthdays/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send me a test" }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove/ })[0]);
    await act(async () => undefined);
    for (const fn of Object.values(actions)) expect(fn).not.toHaveBeenCalled();
  });
});
