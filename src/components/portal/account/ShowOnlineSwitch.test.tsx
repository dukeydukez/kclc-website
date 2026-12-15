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
    expect(screen.getByText("Admins can see when you’re in the portal. A tab left open in the background still counts for up to 10 minutes.")).toBeTruthy();
    expect(sw.className).toMatch(/\bmin-h-11\b/);
    expect(sw.className).toMatch(/\bmin-w-11\b/);
  });

  it("uses the portal's standard easing on the thumb, transform only, and honours reduced motion", () => {
    render(<ShowOnlineSwitch initial />);
    const thumb = screen.getByRole("switch").querySelector("span > span") as HTMLElement;
    expect(thumb.className).toMatch(/\btransition-transform\b/);
    expect(thumb.className).toMatch(/\bease-standard\b/);
    expect(thumb.className).toMatch(/\bmotion-reduce:transition-none\b/);
    expect(thumb.className).not.toMatch(/transition-all/);
  });

  it("has a polite live region that is empty until a save succeeds", () => {
    render(<ShowOnlineSwitch initial />);
    const live = document.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live).toBeTruthy();
    expect(live.textContent).toBe("");
  });

  it("says so after turning it off, then on", async () => {
    setShowOnline.mockResolvedValue({ ok: true });
    render(<ShowOnlineSwitch initial />);
    const live = () => (document.querySelector('[aria-live="polite"]') as HTMLElement).textContent;
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(live()).toBe("Saved. You’re hidden from admins."));
    // The saved line lands a render before the transition's pending flag clears. The switch is disabled
    // while pending, so a click in that gap does nothing (a real person can't click it either). Wait for it.
    await waitFor(() => expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(live()).toBe("Saved. Admins can see you’re online."));
  });

  it("says nothing polite when the save fails; the error keeps role alert", async () => {
    setShowOnline.mockResolvedValue({ ok: false, error: "Something went wrong. Please try again." });
    render(<ShowOnlineSwitch initial />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect((document.querySelector('[aria-live="polite"]') as HTMLElement).textContent).toBe("");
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
