// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadMyBadge = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/push/actions", () => ({ loadMyBadge }));

import { BadgeSync } from "./BadgeSync";
import { restorePushBrowser, stubPushBrowser } from "./testing";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => loadMyBadge.mockReset());
afterEach(() => {
  cleanup();
  restorePushBrowser();
  Reflect.deleteProperty(document, "visibilityState");
});

describe("BadgeSync", () => {
  it("applies the count on mount, capped at 99", async () => {
    const env = stubPushBrowser();
    loadMyBadge.mockResolvedValue(140);
    render(<BadgeSync enabled />);
    await waitFor(() => expect(env.setAppBadge).toHaveBeenCalledWith(99));
  });

  it("applies it again when the app comes back to the foreground, and not when it hides", async () => {
    const env = stubPushBrowser();
    loadMyBadge.mockResolvedValue(2);
    render(<BadgeSync enabled />);
    await waitFor(() => expect(loadMyBadge).toHaveBeenCalledTimes(1));
    act(() => setVisibility("hidden"));
    expect(loadMyBadge).toHaveBeenCalledTimes(1);
    loadMyBadge.mockResolvedValue(0);
    act(() => setVisibility("visible"));
    await waitFor(() => expect(env.clearAppBadge).toHaveBeenCalled());
    expect(loadMyBadge).toHaveBeenCalledTimes(2);
  });

  it("leaves the badge alone when the count is unknown, and never throws", async () => {
    const env = stubPushBrowser();
    loadMyBadge.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("x"));
    render(<BadgeSync enabled />);
    await waitFor(() => expect(loadMyBadge).toHaveBeenCalledTimes(1));
    act(() => setVisibility("visible"));
    await waitFor(() => expect(loadMyBadge).toHaveBeenCalledTimes(2));
    expect(env.setAppBadge).not.toHaveBeenCalled();
    expect(env.clearAppBadge).not.toHaveBeenCalled();
  });

  it("does nothing when disabled", async () => {
    stubPushBrowser();
    render(<BadgeSync enabled={false} />);
    act(() => setVisibility("visible"));
    await act(async () => undefined);
    expect(loadMyBadge).not.toHaveBeenCalled();
  });
});
