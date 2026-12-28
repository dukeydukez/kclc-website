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

  it("shows the warning line with an SVG icon and the lead in bold", () => {
    const warning = "Celine can’t get in yet: two-step setup not done (required since January 5, 2027).";
    const { container } = render(<ViewAsBanner value={banner({ warning })} />);
    const line = container.querySelector("[data-view-as-warning]");
    expect(line?.textContent).toBe(warning);
    expect(line?.textContent).not.toContain("⚠");
    expect(line?.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    const lead = screen.getByText("Celine can’t get in yet:");
    expect(lead.tagName).toBe("STRONG");
  });

  it("shows a warning with no colon as one plain line", () => {
    render(<ViewAsBanner value={banner({ warning: "Celine can’t get in yet." })} />);
    expect(screen.getByText("Celine can’t get in yet.").tagName).not.toBe("STRONG");
  });

  it("has no warning line when there is none", () => {
    const { container } = render(<ViewAsBanner value={banner()} />);
    expect(container.querySelector("[data-view-as-warning]")).toBeNull();
    expect(container.querySelector("[data-view-as-warning] svg")).toBeNull();
  });

  it("glues each separator dot to the word after it, so a line never ends in one", () => {
    const { container } = render(<ViewAsBanner value={banner()} />);
    const dots = [...container.querySelectorAll("[data-sep]")];
    expect(dots.length).toBe(3);
    for (const dot of dots) expect(dot.nextSibling?.textContent).toBe("\u00A0");
  });

  it("puts the ministries on their own line on a phone, with no dot in front", () => {
    const { container } = render(<ViewAsBanner value={banner()} />);
    const lines = container.querySelectorAll("[data-view-as-who] > p");
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line.className).toMatch(/\btruncate\b.*\blg:contents\b/);
    const ministryDot = lines[1].querySelector("[data-sep]")!.parentElement!;
    expect(ministryDot.className).toBe("hidden lg:inline");
  });

  it("has one line when there are no ministries", () => {
    const { container } = render(<ViewAsBanner value={banner({ ministries: [] })} />);
    expect(container.querySelectorAll("[data-view-as-who] > p")).toHaveLength(1);
  });

  it("shortens more than two ministries to two and a count on a phone, keeping the full list for screen readers and desktop", () => {
    const ministries = ["Children’s Ministry", "Hospitality", "Media", "Prayer", "Worship"];
    const { container } = render(<ViewAsBanner value={banner({ ministries })} />);
    const short = container.querySelector("[data-ministries-short]")!;
    expect(short.getAttribute("aria-hidden")).toBe("true");
    expect(short.className).toMatch(/\blg:hidden\b/);
    expect(short.textContent?.replace(/\u00A0/g, " ")).toBe("Children’s Ministry, Hospitality +3");
    const full = container.querySelector("[data-ministries-full]")!;
    expect(full.textContent?.replace(/\u00A0/g, " ")).toBe("Children’s Ministry, Hospitality, Media, Prayer, Worship");
    expect(full.className).toMatch(/\bsr-only\b/);
    expect(full.className).toMatch(/\blg:not-sr-only\b/);
  });

  it("shows two ministries once, unshortened", () => {
    const { container } = render(<ViewAsBanner value={banner()} />);
    expect(container.querySelector("[data-ministries-short]")).toBeNull();
    expect(screen.getAllByText("Graphics, Media")).toHaveLength(1);
  });

  it("keeps the details' box at two text lines on a phone so the bar keeps one height", () => {
    const { container } = render(<ViewAsBanner value={banner()} />);
    expect(container.querySelector("[data-view-as-who]")!.parentElement!.className).toMatch(/\bmin-h-10\b/);
  });

  it("makes the minutes bold and says so once in the last five minutes", () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    vi.setSystemTime(NOW);
    const { container } = render(<ViewAsBanner value={banner({ expiresAt: at(6) })} />);
    const live = container.querySelector("[data-view-as-live]")!;
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toBe("");
    expect(screen.getByText("6 min left").className).not.toMatch(/\bfont-semibold\b/);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("5 min left").className).toMatch(/\bfont-semibold\b/);
    expect(live.textContent).toBe("Viewing as Celine R. ends in 5 minutes.");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("4 min left")).toBeTruthy();
    expect(live.textContent).toBe("Viewing as Celine R. ends in 5 minutes.");
  });

  it("says one minute in the singular", () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    vi.setSystemTime(NOW);
    const { container } = render(<ViewAsBanner value={banner({ expiresAt: at(1) })} />);
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(container.querySelector("[data-view-as-live]")!.textContent).toBe("Viewing as Celine R. ends in 1 minute.");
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

  it("leaves the live region out of the server HTML, even with under five minutes left", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(<ViewAsBanner value={banner({ expiresAt: at(3) })} />);
    expect(html).not.toContain("ends in");
  });

  it("remembers who was viewed just before the expiry reload, for the ended notice", () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    vi.setSystemTime(NOW);
    sessionStorage.clear();
    render(<ViewAsBanner value={banner()} />);
    act(() => {
      vi.advanceTimersByTime(24 * 60_000 + 1_000);
    });
    expect(JSON.parse(sessionStorage.getItem("portal:view-as-ended")!)).toMatchObject({ name: "Celine R." });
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

  it("shows Ending now in bold, the most urgent moment", () => {
    render(<ViewAsBanner value={banner({ expiresAt: at(-0.01) })} />);
    expect(screen.getByText("Ending now").className).toMatch(/\bfont-semibold\b/);
  });

  it("has no decorative dot before the name", () => {
    const { container } = render(<ViewAsBanner value={banner()} />);
    expect(container.querySelector("[data-view-as-who] .rounded-full")).toBeNull();
  });
});
