// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const lockSensitiveFolders = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/portal/files/unlock", () => ({ lockSensitiveFolders: () => lockSensitiveFolders() }));

const { UnlockedBanner } = await import("./UnlockedBanner");

// 3:42 p.m. in Toronto on December 16, 2026 (EST, UTC-5).
const LOCK_AT = "2026-12-16T20:42:00.000Z";
const LOCKED_AGAIN = "This folder locked again. Enter your code to keep going.";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-16T20:30:00.000Z"));
  refresh.mockReset();
  lockSensitiveFolders.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("UnlockedBanner", () => {
  it("says when the folder locks, in Toronto time", () => {
    render(<UnlockedBanner lockAt={LOCK_AT}><p>Secret list</p></UnlockedBanner>);
    expect(screen.getByText("Unlocked until 3:42 p.m. It locks again on its own.")).toBeTruthy();
    expect(screen.getByText("Secret list")).toBeTruthy();
  });

  it("flips to the locked-again copy at lockAt, hides what it wraps and refreshes", () => {
    render(<UnlockedBanner lockAt={LOCK_AT}><p>Secret list</p></UnlockedBanner>);
    act(() => {
      vi.advanceTimersByTime(11 * 60_000);
    });
    expect(screen.getByText("Secret list")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText(LOCKED_AGAIN)).toBeTruthy();
    expect(screen.queryByText("Secret list")).toBeNull();
    expect(screen.queryByRole("button", { name: "Lock now" })).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("Lock now calls the action, hides the list and refreshes", async () => {
    lockSensitiveFolders.mockResolvedValue({ ok: true });
    render(<UnlockedBanner lockAt={LOCK_AT}><p>Secret list</p></UnlockedBanner>);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock now" }));
    });
    expect(lockSensitiveFolders).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Secret list")).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });

  it("a failed Lock now shows the error and keeps the folder open", async () => {
    lockSensitiveFolders.mockResolvedValue({ ok: false, error: "Something went wrong. Please try again." });
    render(<UnlockedBanner lockAt={LOCK_AT}><p>Secret list</p></UnlockedBanner>);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock now" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
  });

  it("the preview never calls the action or refreshes", async () => {
    render(<UnlockedBanner lockAt="2026-12-16T20:00:00.000Z" preview><p>Secret list</p></UnlockedBanner>);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText(LOCKED_AGAIN)).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
    cleanup();
    render(<UnlockedBanner lockAt={LOCK_AT} preview><p>Secret list</p></UnlockedBanner>);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lock now" }));
    });
    expect(lockSensitiveFolders).not.toHaveBeenCalled();
  });
});
