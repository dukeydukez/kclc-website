// @vitest-environment jsdom
import { render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const markSeen = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/seen/actions", () => ({ markSeen }));

import { MarkSeen } from "./MarkSeen";
import { SEEN_EVENT } from "@/lib/portal/seen/events";

afterEach(() => vi.clearAllMocks());

function listen() {
  const heard: unknown[] = [];
  const on = (e: Event) => heard.push((e as CustomEvent).detail);
  window.addEventListener(SEEN_EVENT, on);
  return { heard, stop: () => window.removeEventListener(SEEN_EVENT, on) };
}

describe("MarkSeen", () => {
  it("marks its section once on mount and announces it", async () => {
    markSeen.mockResolvedValue({ ok: true });
    const { heard, stop } = listen();
    render(<MarkSeen section="forum" />);
    await waitFor(() => expect(heard).toEqual([{ sections: ["forum"] }]));
    expect(markSeen).toHaveBeenCalledTimes(1);
    expect(markSeen).toHaveBeenCalledWith("forum");
    stop();
  });

  it("marks changes and announces it", async () => {
    markSeen.mockResolvedValue({ ok: true });
    const { heard, stop } = listen();
    render(<MarkSeen section="changes" />);
    await waitFor(() => expect(heard).toEqual([{ sections: ["changes"] }]));
    expect(markSeen).toHaveBeenCalledWith("changes");
    stop();
  });

  it("announces nothing when the action fails", async () => {
    markSeen.mockResolvedValue({ ok: false });
    const { heard, stop } = listen();
    render(<MarkSeen section="updates" />);
    await waitFor(() => expect(markSeen).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(heard).toEqual([]);
    stop();
  });

  it("stays silent when the call itself rejects", async () => {
    markSeen.mockRejectedValue(new Error("x"));
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const { heard, stop } = listen();
    render(<MarkSeen section="forum" />);
    await waitFor(() => expect(markSeen).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(heard).toEqual([]);
    expect(unhandled).not.toHaveBeenCalled();
    process.off("unhandledRejection", unhandled);
    stop();
  });

  it("applies the badge the action returns", async () => {
    const setAppBadge = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "setAppBadge", { value: setAppBadge, configurable: true });
    markSeen.mockResolvedValue({ ok: true, badge: 3 });
    render(<MarkSeen section="forum" />);
    await waitFor(() => expect(setAppBadge).toHaveBeenCalledWith(3));
    Reflect.deleteProperty(navigator, "setAppBadge");
  });

  it("leaves the badge alone when the action returns none", async () => {
    const setAppBadge = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "setAppBadge", { value: setAppBadge, configurable: true });
    markSeen.mockResolvedValue({ ok: true, badge: null });
    render(<MarkSeen section="forum" />);
    await waitFor(() => expect(markSeen).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    expect(setAppBadge).not.toHaveBeenCalled();
    Reflect.deleteProperty(navigator, "setAppBadge");
  });

  it("doesn't mark twice under StrictMode", async () => {
    markSeen.mockResolvedValue({ ok: true });
    render(
      <StrictMode>
        <MarkSeen section="calendar" />
      </StrictMode>,
    );
    await waitFor(() => expect(markSeen).toHaveBeenCalledTimes(1));
  });
});
