// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PortalClock } from "./PortalClock";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T12:58:30Z")); // 7:58:30 AM Toronto
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PortalClock", () => {
  it("shows the Toronto date and time in the sidebar", () => {
    render(<PortalClock look="sidebar" />);
    expect(screen.getByText("Tuesday, December 15")).toBeTruthy();
    expect(screen.getByText("7:58 AM")).toBeTruthy();
  });

  it("shows only the time in the phone bar", () => {
    render(<PortalClock look="bar" />);
    expect(screen.getByText("7:58 AM")).toBeTruthy();
    expect(screen.queryByText("Tuesday, December 15")).toBeNull();
  });

  it("turns over when the minute does", () => {
    render(<PortalClock look="bar" />);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByText("7:59 AM")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("8:00 AM")).toBeTruthy();
  });

  it("catches up when a background tab comes back", () => {
    render(<PortalClock look="bar" />);
    vi.setSystemTime(new Date("2026-12-15T15:10:05Z")); // timers paused in the background
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByText("10:10 AM")).toBeTruthy();
  });

  it("stops its timer when it goes away", () => {
    const { unmount } = render(<PortalClock look="bar" />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps its space before it mounts, so nothing shifts", () => {
    const { container } = render(<PortalClock look="sidebar" />);
    expect(container.firstElementChild?.className).toContain("h-14");
  });
});
