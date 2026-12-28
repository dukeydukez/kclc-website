// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VIEW_AS_EXIT_ROUTE } from "@/lib/portal/access";
import type { ViewAsBanner as BannerValue } from "@/lib/portal/view-as/state";
import { CELINE_BANNER, CELINE_ID } from "./fixtures";
import { FakeChannel, restoreBroadcastChannel, stubBroadcastChannel } from "./testing";

const reloadPage = vi.fn();
const goTo = vi.fn();
vi.mock("./reload", () => ({ reloadPage: () => reloadPage(), goTo: (href: string) => goTo(href) }));

const { ViewAsBanner } = await import("./ViewAsBanner");
const { VIEW_AS_CHANNEL } = await import("./broadcast");

const NOW = Date.parse("2026-12-28T15:06:00Z");
const at = (minutesFromNow: number) => new Date(NOW + minutesFromNow * 60_000).toISOString();
const banner = (extra: Partial<BannerValue> = {}): BannerValue => ({ ...CELINE_BANNER, expiresAt: at(24), ...extra });

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  stubBroadcastChannel();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
    const { reason } = JSON.parse(String(init.body)) as { reason: string };
    const next = reason === "exit" ? `/portal/admin/people/${CELINE_ID}` : "/portal/admin/people";
    return new Response(JSON.stringify({ next }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  restoreBroadcastChannel();
});

describe("ViewAsBanner", () => {
  it("shows name, role and ministries", () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    vi.setSystemTime(NOW);
    render(<ViewAsBanner value={banner()} />);
    expect(screen.getByText("Viewing as Celine R.")).toBeTruthy();
    expect(screen.getByText("Staff")).toBeTruthy();
    expect(screen.getByText("Graphics, Media")).toBeTruthy();
    expect(screen.getByText("Read-only")).toBeTruthy();
    expect(screen.getByText("24 min left")).toBeTruthy();
  });

  it("leaves the ministries out when there are none", () => {
    render(<ViewAsBanner value={banner({ ministries: [] })} />);
    expect(screen.queryByText("None")).toBeNull();
  });

  it("names someone with a blank name as this person", () => {
    render(<ViewAsBanner value={banner({ name: "", firstName: "this person" })} />);
    expect(screen.getByText("Viewing as this person")).toBeTruthy();
  });

  it("counts the minutes down", () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    vi.setSystemTime(NOW);
    render(<ViewAsBanner value={banner()} />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("23 min left")).toBeTruthy();
  });

  it("shows the warning line with the ⚠ icon when set", () => {
    const warning = "Celine can’t get in yet: two-step setup not done (required since January 5, 2027).";
    render(<ViewAsBanner value={banner({ warning })} />);
    const line = screen.getByText(warning);
    expect(line.closest("[data-view-as-warning]")?.textContent).toContain("⚠");
  });

  it("has no warning line when there is none", () => {
    const { container } = render(<ViewAsBanner value={banner()} />);
    expect(container.querySelector("[data-view-as-warning]")).toBeNull();
    expect(container.textContent).not.toContain("⚠");
  });

  it("Exit posts reason exit and loads next", async () => {
    render(<ViewAsBanner value={banner()} />);
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(`/portal/admin/people/${CELINE_ID}`));
    expect(fetchMock).toHaveBeenCalledWith(
      VIEW_AS_EXIT_ROUTE,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "exit" }) }),
    );
  });

  it("Switch person posts reason switch", async () => {
    render(<ViewAsBanner value={banner()} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch person" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/portal/admin/people"));
    expect(fetchMock).toHaveBeenCalledWith(
      VIEW_AS_EXIT_ROUTE,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "switch" }) }),
    );
  });

  it("Exit tells the other open tabs the view ended", async () => {
    render(<ViewAsBanner value={banner()} />);
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    await waitFor(() => expect(goTo).toHaveBeenCalled());
    expect(FakeChannel.posted).toEqual([{ name: VIEW_AS_CHANNEL, data: "ended" }]);
  });

  it("loads only a portal path from the answer", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ next: "https://evil.test/" }), { status: 200 }));
    render(<ViewAsBanner value={banner()} />);
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/portal"));
  });

  it("says so and stays when Exit fails", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "x" }), { status: 503 }));
    render(<ViewAsBanner value={banner()} />);
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(await screen.findByText("We couldn’t end the view. Please try again.")).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    expect(FakeChannel.posted).toEqual([]);
    expect((screen.getByRole("button", { name: "Exit" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("reloads the page at expiry", () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    vi.setSystemTime(NOW);
    render(<ViewAsBanner value={banner()} />);
    act(() => {
      vi.advanceTimersByTime(24 * 60_000 - 1_000);
    });
    expect(reloadPage).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it("banner is burgundy with white text", () => {
    render(<ViewAsBanner value={banner()} />);
    const bar = screen.getByRole("region", { name: "Viewing as someone else" });
    expect(bar.className).toMatch(/\bbg-burgundy\b/);
    expect(bar.className).toMatch(/\btext-white\b/);
    expect(bar.className).not.toMatch(/transition-all/);
  });

  it("Exit and Switch person are at least 44 px tall", () => {
    render(<ViewAsBanner value={banner()} />);
    for (const name of ["Exit", "Switch person"]) {
      expect(screen.getByRole("button", { name }).className).toMatch(/\bmin-h-11\b/);
    }
  });
});
