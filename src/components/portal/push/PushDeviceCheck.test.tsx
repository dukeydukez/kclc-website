// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  touchPushDevice: vi.fn(),
  forgetPushDevice: vi.fn(),
  savePushSubscription: vi.fn(),
}));
vi.mock("@/lib/portal/push/actions", () => actions);

import { DEVICE_ID_KEY, OPTED_IN_KEY, PUSH_CHANGED_EVENT } from "./browser";
import { PushDeviceCheck } from "./PushDeviceCheck";
import { TEST_ENDPOINT, TEST_KEYS, restorePushBrowser, stubPushBrowser } from "./testing";

const settle = () => act(async () => new Promise((r) => setTimeout(r, 10)));

beforeEach(() => {
  localStorage.clear();
  for (const fn of Object.values(actions)) fn.mockReset();
  actions.forgetPushDevice.mockResolvedValue({ ok: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  restorePushBrowser();
  vi.restoreAllMocks();
});

describe("PushDeviceCheck (handover)", () => {
  it("with a live subscription whose touch returns owned: false, it forgets with the endpoint and keys and unsubscribes", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    const live = env.state.subscription;
    localStorage.setItem(OPTED_IN_KEY, "1");
    localStorage.setItem(DEVICE_ID_KEY, "previous-owner-row");
    actions.touchPushDevice.mockResolvedValue({ ok: true, owned: false });
    const heard = vi.fn();
    window.addEventListener(PUSH_CHANGED_EVENT, heard);
    render(<PushDeviceCheck enabled />);
    await waitFor(() => expect(live?.unsubscribe).toHaveBeenCalled());
    expect(actions.touchPushDevice).toHaveBeenCalledWith({ endpoint: TEST_ENDPOINT });
    expect(actions.forgetPushDevice).toHaveBeenCalledWith({ endpoint: TEST_ENDPOINT, keys: TEST_KEYS });
    expect(actions.forgetPushDevice.mock.invocationCallOrder[0]).toBeLessThan(live!.unsubscribe.mock.invocationCallOrder[0]);
    expect(localStorage.getItem(OPTED_IN_KEY)).toBeNull();
    expect(localStorage.getItem(DEVICE_ID_KEY)).toBeNull();
    await waitFor(() => expect(env.clearAppBadge).toHaveBeenCalled());
    expect(heard).toHaveBeenCalled();
    window.removeEventListener(PUSH_CHANGED_EVENT, heard);
  });

  it("owned: true only touches", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    actions.touchPushDevice.mockResolvedValue({ ok: true, owned: true });
    render(<PushDeviceCheck enabled />);
    await waitFor(() => expect(actions.touchPushDevice).toHaveBeenCalledTimes(1));
    await settle();
    expect(actions.forgetPushDevice).not.toHaveBeenCalled();
    expect(env.state.subscription?.unsubscribe).not.toHaveBeenCalled();
  });

  it("an error does nothing: no forget, no unsubscribe", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    actions.touchPushDevice.mockResolvedValue({ ok: false });
    render(<PushDeviceCheck enabled />);
    await waitFor(() => expect(actions.touchPushDevice).toHaveBeenCalled());
    await settle();
    expect(actions.forgetPushDevice).not.toHaveBeenCalled();
    expect(env.state.subscription?.unsubscribe).not.toHaveBeenCalled();
  });

  it("a rejected call does nothing either", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    actions.touchPushDevice.mockRejectedValue(new Error("deploy skew"));
    render(<PushDeviceCheck enabled />);
    await waitFor(() => expect(actions.touchPushDevice).toHaveBeenCalled());
    await settle();
    expect(env.state.subscription?.unsubscribe).not.toHaveBeenCalled();
  });

  it("does nothing without a live subscription", async () => {
    stubPushBrowser({ permission: "granted" });
    render(<PushDeviceCheck enabled />);
    await settle();
    expect(actions.touchPushDevice).not.toHaveBeenCalled();
  });

  it("nothing happens with the feature off", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    render(<PushDeviceCheck enabled={false} />);
    await settle();
    expect(env.getRegistration).not.toHaveBeenCalled();
    expect(actions.touchPushDevice).not.toHaveBeenCalled();
  });

  it("guard: savePushSubscription is never called on mount, only after a click", async () => {
    stubPushBrowser({ permission: "granted", subscribed: true });
    actions.touchPushDevice.mockResolvedValue({ ok: true, owned: false });
    render(
      <StrictMode>
        <PushDeviceCheck enabled />
      </StrictMode>,
    );
    await waitFor(() => expect(actions.forgetPushDevice).toHaveBeenCalled());
    await settle();
    expect(actions.touchPushDevice).toHaveBeenCalledTimes(1);
    expect(actions.savePushSubscription).not.toHaveBeenCalled();
  });
});
