// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PREF_CHANNEL } from "@/lib/portal/online/prefSync";
import { ONLINE_PREF_EVENT, type OnlinePrefDetail } from "@/lib/portal/online/presence";
import { FakeBroadcastChannel } from "@/test/fakeBroadcastChannel";

const setShowOnline = vi.fn();
vi.mock("@/lib/portal/account/actions", () => ({ setShowOnline: (on: boolean) => setShowOnline(on) }));

const { ShowOnlineSwitch } = await import("./ShowOnlineSwitch");

afterEach(() => {
  cleanup();
  setShowOnline.mockReset();
  vi.unstubAllGlobals();
  FakeBroadcastChannel.open.clear();
});

describe("ShowOnlineSwitch", () => {
  it("renders a labelled switch with the help text", () => {
    render(<ShowOnlineSwitch initial />);
    const sw = screen.getByRole("switch", { name: "Show me as online" });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Admins see a green dot when you have the portal open.")).toBeTruthy();
    expect(sw.className).toMatch(/\bmin-h-11\b/);
    expect(sw.className).toMatch(/\bmin-w-11\b/);
  });

  it("saves the flipped value, then announces it", async () => {
    setShowOnline.mockResolvedValue({ ok: true });
    const heard: OnlinePrefDetail[] = [];
    const listener = (e: Event) => heard.push((e as CustomEvent<OnlinePrefDetail>).detail);
    window.addEventListener(ONLINE_PREF_EVENT, listener);
    render(<ShowOnlineSwitch initial />);
    fireEvent.click(screen.getByRole("switch", { name: "Show me as online" }));
    await waitFor(() => expect(heard).toEqual([{ showOnline: false }]));
    expect(setShowOnline).toHaveBeenCalledWith(false);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    window.removeEventListener(ONLINE_PREF_EVENT, listener);
  });

  it("restores the old state and shows the error when the save fails", async () => {
    setShowOnline.mockResolvedValue({ ok: false, error: "Something went wrong. Please try again." });
    const heard = vi.fn();
    window.addEventListener(ONLINE_PREF_EVENT, heard);
    render(<ShowOnlineSwitch initial={false} />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Something went wrong"));
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    expect(heard).not.toHaveBeenCalled();
    window.removeEventListener(ONLINE_PREF_EVENT, heard);
  });

  it("reverts and shows neutral copy when the action rejects", async () => {
    setShowOnline.mockRejectedValue(new Error("network"));
    const heard = vi.fn();
    window.addEventListener(ONLINE_PREF_EVENT, heard);
    render(<ShowOnlineSwitch initial />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Something went wrong. Please try again."));
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    expect(heard).not.toHaveBeenCalled();
    window.removeEventListener(ONLINE_PREF_EVENT, heard);
  });

  it("tells the person's other open tabs too", async () => {
    vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
    setShowOnline.mockResolvedValue({ ok: true });
    const otherTab = new FakeBroadcastChannel(PREF_CHANNEL);
    const heard = vi.fn();
    otherTab.addEventListener("message", (e) => heard(e.data));
    render(<ShowOnlineSwitch initial />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(heard).toHaveBeenCalledWith({ showOnline: false }));
  });
});
