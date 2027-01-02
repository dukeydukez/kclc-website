// @vitest-environment jsdom
// D7: the view tabs stay on one row at 390 px without losing the queue count.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CalendarFiltersProvider } from "./CalendarFiltersContext";
import { CalendarHeader } from "./CalendarHeader";

afterEach(cleanup);

const props = {
  basePath: "/portal/calendar",
  tab: "month" as const,
  month: "2027-03",
  monthLabel: "March 2027",
  prev: { month: "2027-02", label: "February 2027" },
  next: { month: "2027-04", label: "April 2027" },
  leadership: true,
  queueCount: 3,
  proposeHref: "/portal/calendar/new",
};

describe("CalendarHeader tabs", () => {
  it("keeps the tabs on one row that scrolls rather than wraps", () => {
    render(<CalendarHeader {...props} />);
    const list = screen.getByRole("navigation", { name: "Calendar views" }).querySelector("ul") as HTMLElement;
    expect(list.className).toMatch(/\bflex-nowrap\b/);
    expect(list.className).toMatch(/\boverflow-x-auto\b/);
  });

  it("shortens the queue label on phones and keeps the count in both", () => {
    render(<CalendarHeader {...props} />);
    const queue = screen.getByRole("link", { name: /approv/i });
    const short = queue.querySelector(".sm\\:hidden");
    const full = queue.querySelector(".sm\\:inline");
    expect(short?.textContent).toBe("Approvals (3)");
    expect(full?.textContent).toBe("Waiting for approval (3)");
    expect(queue.className).toMatch(/\bwhitespace-nowrap\b/);
  });
});

describe("CalendarHeader theme", () => {
  it("prints the month's theme under the h1 with the year's priorities", () => {
    render(<CalendarHeader {...props} />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.nextElementSibling?.textContent).toBe("March theme: Life Management");
    const priorities = screen.getByRole("list", { name: "2027 priorities" });
    expect(priorities.textContent).toBe("Manifest GrowthManifest ProvisionManifest Impact");
    // Nothing in the grid is keyed to them, so no legend or key wording, visible or not.
    const header = priorities.closest("header") as HTMLElement;
    expect(header.textContent).not.toMatch(/legend|\bkey\b/i);
    expect(header.innerHTML).not.toMatch(/aria-label="[^"]*(legend|key)/i);
  });

  it("drops the theme outside 2027 but keeps the priorities", () => {
    render(<CalendarHeader {...props} month="2026-12" monthLabel="December 2026" />);
    expect(screen.queryByText(/theme:/)).toBeNull();
    expect(screen.getByRole("list", { name: "2027 priorities" })).toBeTruthy();
  });

  it("shows this month's count on each priority, zero included, as a set", () => {
    const priorityCounts = [
      { priority: "Manifest Growth" as const, count: 4 },
      { priority: "Manifest Provision" as const, count: 1 },
      { priority: "Manifest Impact" as const, count: 0 },
    ];
    render(<CalendarHeader {...props} priorityCounts={priorityCounts} />);
    const chips = Array.from(screen.getByRole("list", { name: "2027 priorities" }).querySelectorAll("li"));
    // What's seen: "Manifest Growth · 4". The dot and number are hidden from screen readers.
    const without = (li: Element, selector: string) => {
      const clone = li.cloneNode(true) as HTMLElement;
      clone.querySelectorAll(selector).forEach((n) => n.remove());
      return clone.textContent;
    };
    expect(chips.map((li) => without(li, ".sr-only"))).toEqual([
      "Manifest Growth\u00a0·\u00a04",
      "Manifest Provision\u00a0·\u00a01",
      "Manifest Impact\u00a0·\u00a00",
    ]);
    // What's heard: "Manifest Growth, 4 events this month".
    const heard = chips.map((li) => without(li, "[aria-hidden='true']"));
    expect(heard).toEqual(["Manifest Growth, 4 events this month", "Manifest Provision, 1 event this month", "Manifest Impact, 0 events this month"]);
    // Still labels, not filters.
    chips.forEach((li) => expect(li.querySelector("a, button")).toBeNull());
  });

  it("shows neither on the approval queue", () => {
    render(<CalendarHeader {...props} tab="queue" />);
    expect(screen.queryByText(/theme:/)).toBeNull();
    expect(screen.queryByRole("list", { name: "2027 priorities" })).toBeNull();
  });
});

describe("CalendarHeader export", () => {
  const ICS = /^Add to my calendar \(\.ics\)/;
  const PRINT = /^Print or save as PDF/;
  const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
  const open = () => {
    const toggle = screen.getByRole("button", { name: "Export month" });
    fireEvent.click(toggle);
    return toggle;
  };

  it("offers the month as a .ics file and as a printable page, with the tab, and says what each does", () => {
    render(<CalendarHeader {...props} tab="agenda" />);
    open();
    expect(screen.getByRole("list", { name: "Export this month" })).toBeTruthy();
    const ics = screen.getByRole("link", { name: ICS });
    const print = screen.getByRole("link", { name: PRINT });
    expect(ics.getAttribute("href")).toBe("/portal/calendar/export/ics?view=agenda&month=2027-03");
    // The route sends it as an attachment; no download attribute.
    expect(ics.hasAttribute("download")).toBe(false);
    expect(ics.textContent).toContain("Google, Apple or Outlook");
    expect(print.getAttribute("href")).toBe("/portal/calendar/print?view=agenda&month=2027-03");
    expect(print.textContent).toContain("Opens a printable page");
  });

  it("heads the panel with the month it exports, on a gold rule", () => {
    render(<CalendarHeader {...props} />);
    open();
    const panel = screen.getByRole("list", { name: "Export this month" }).parentElement as HTMLElement;
    expect(panel.className).toMatch(/\bborder-t-2\b/);
    expect(panel.className).toMatch(/\bborder-gold\b/);
    expect(panel.textContent).toMatch(/^ExportMarch 2027/);
  });

  it("carries the filters chosen on the screen", () => {
    render(
      <CalendarFiltersProvider initial={{ ministryId: YOUTH, supportTeam: "media" }}>
        <CalendarHeader {...props} />
      </CalendarFiltersProvider>,
    );
    open();
    expect(screen.getByRole("link", { name: ICS }).getAttribute("href")).toBe(`/portal/calendar/export/ics?view=month&month=2027-03&ministry=${YOUTH}&team=media`);
    expect(screen.getByRole("link", { name: PRINT }).getAttribute("href")).toBe(`/portal/calendar/print?view=month&month=2027-03&ministry=${YOUTH}&team=media`);
  });

  it("turns both off when the screen shows declined events, and says why", () => {
    render(
      <CalendarFiltersProvider initial={{ status: "declined" }}>
        <CalendarHeader {...props} />
      </CalendarFiltersProvider>,
    );
    open();
    expect(screen.queryByRole("link", { name: ICS })).toBeNull();
    expect(screen.queryByRole("link", { name: PRINT })).toBeNull();
    expect(screen.getByText("Exports never include declined events.")).toBeTruthy();
    const off = screen.getByText("Print or save as PDF").closest("[aria-disabled='true']");
    expect(off).toBeTruthy();
  });

  it("closes on Escape and hands focus back to its button", () => {
    render(<CalendarHeader {...props} />);
    const toggle = open();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(screen.getByRole("link", { name: PRINT }), { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: PRINT })).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });

  it("closes and returns focus to its button once the .ics file is chosen", () => {
    render(<CalendarHeader {...props} />);
    const toggle = open();
    const ics = screen.getByRole("link", { name: ICS });
    // jsdom can't follow links; the test only needs the handler.
    ics.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(ics);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("closes when focus leaves it", () => {
    render(
      <>
        <CalendarHeader {...props} />
        <button type="button">Elsewhere</button>
      </>,
    );
    const toggle = open();
    fireEvent.blur(screen.getByRole("link", { name: PRINT }), { relatedTarget: screen.getByRole("button", { name: "Elsewhere" }) });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("uses a 3:1 edge on the button and the panel", () => {
    render(<CalendarHeader {...props} />);
    const toggle = open();
    expect(toggle.className).toMatch(/\bborder-line\b/);
    expect((document.getElementById(toggle.getAttribute("aria-controls") as string) as HTMLElement).className).toMatch(/\bring-line\b/);
  });

  it("isn't on the approval queue", () => {
    render(<CalendarHeader {...props} tab="queue" />);
    expect(screen.queryByRole("button", { name: "Export month" })).toBeNull();
  });
});
