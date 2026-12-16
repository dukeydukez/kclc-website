// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { previewMonth } from "@/app/portal/preview/calendar/fixtures";
import { filterItems } from "@/lib/portal/calendar/view";
import { CalendarView } from "./CalendarView";

afterEach(cleanup);

describe("CalendarView month grid", () => {
  it("is a grid whose cells read the full date", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const grid = screen.getByRole("grid");
    const cell = within(grid).getByRole("gridcell", { name: /Friday, March 19, 2027/ });
    expect(cell.getAttribute("aria-label")).toMatch(/2 events/);
    expect(within(grid).getByRole("gridcell", { name: /Sunday, March 28, 2027.*Reserved/i })).toBeTruthy();
  });

  it("keys the phone grid's marks in words, Reserved included", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const key = screen.getByRole("list", { name: "Calendar key" });
    const items = within(key).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["Approved event", "Proposed event", "Staff birthday", "Reserved date", "Chosen day"]);
    const reserved = screen.getByRole("gridcell", { name: /Sunday, March 28, 2027/ });
    expect(reserved.className).toMatch(/\bbg-burgundy\/10\b/);
  });

  it("moves between days with the arrow keys and selects with Enter", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const start = screen.getByRole("gridcell", { name: /Friday, March 19, 2027/ });
    start.focus();
    fireEvent.keyDown(start, { key: "ArrowDown" });
    const next = document.activeElement as HTMLElement;
    expect(next.getAttribute("aria-label")).toMatch(/Friday, March 26, 2027/);
    fireEvent.keyDown(next, { key: "Enter" });
    expect(next.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("heading", { name: "Friday, March 26, 2027" })).toBeTruthy();
  });

  it("filters by ministry", () => {
    render(<CalendarView screen={previewMonth()} view="agenda" />);
    expect(screen.getAllByText("Sunday service").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Ministry"), { target: { value: screen.getByRole("option", { name: "Youth" }).getAttribute("value") } });
    expect(screen.queryByText("Sunday service")).toBeNull();
    expect(screen.getAllByText("Youth Night").length).toBeGreaterThan(0);
  });
});

describe("CalendarView proposed and chosen markers", () => {
  it("tells proposed from approved by shape and in words, not colour alone", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const grid = screen.getByRole("grid");
    const proposedCell = within(grid)
      .getAllByRole("gridcell")
      .find((c) => /proposed/.test(c.getAttribute("aria-label") ?? ""));
    expect(proposedCell?.getAttribute("aria-label")).toMatch(/\d+ proposed/);
    // Phone dot: a hollow ring. Desktop bar: dashed.
    expect(proposedCell?.querySelector(".border-gold-deep.bg-transparent")).toBeTruthy();
    expect(proposedCell?.querySelector(".border-dashed.border-gold-deep")).toBeTruthy();
    expect(grid.querySelector(".bg-gold, .border-gold, .ring-gold")).toBeNull();
  });

  it("marks the chosen day with a heavier navy ring and a fill", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const chosen = screen.getAllByRole("gridcell").find((c) => c.getAttribute("aria-selected") === "true") as HTMLElement;
    expect(chosen.className).toMatch(/ring-\[3px\]/);
    expect(chosen.className).toMatch(/\bring-navy\b/);
    expect(chosen.className).toMatch(/bg-gold\/15/);
  });
});

describe("CalendarView filters disclosure", () => {
  it("hides the four selects behind one Filters button below lg", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const button = screen.getByRole("button", { name: /^Filters/ });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.className).toMatch(/\bmin-h-11\b/);
    expect(button.className).toMatch(/\blg:hidden\b/);
    const panel = document.getElementById(button.getAttribute("aria-controls") ?? "") as HTMLElement;
    expect(panel.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(panel.className).toMatch(/\blg:grid\b/);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(panel.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  });

  it("shows how many filters are active", () => {
    render(<CalendarView screen={previewMonth()} view="agenda" />);
    const button = screen.getByRole("button", { name: /^Filters/ });
    expect(button.textContent).not.toMatch(/\d/);
    fireEvent.change(screen.getByLabelText("Ministry"), { target: { value: screen.getByRole("option", { name: "Youth" }).getAttribute("value") } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "confirmed" } });
    expect(button.textContent).toMatch(/2 active/);
  });
});

describe("CalendarView headings and announcements", () => {
  it("puts the day panel heading at h2, straight under the page h1", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const heading = screen.getAllByRole("heading").find((h) => /2027/.test(h.textContent ?? ""));
    expect(heading?.tagName).toBe("H2");
    expect(document.querySelector("h3")).toBeNull();
  });

  it("uses h2 for agenda days", () => {
    render(<CalendarView screen={previewMonth()} view="agenda" />);
    const days = screen.getAllByRole("heading", { level: 2 });
    expect(days.length).toBeGreaterThan(0);
    expect(document.querySelector("h3")).toBeNull();
  });

  it("announces a short summary of the chosen day, not the whole panel", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const live = Array.from(document.querySelectorAll("[aria-live]"));
    // One small status region, so a change is announced once; the day panel is not live.
    expect(live).toHaveLength(1);
    expect(live[0].tagName).toBe("P");
    const start = screen.getByRole("gridcell", { name: /Friday, March 19, 2027/ });
    fireEvent.keyDown(start, { key: "Enter" });
    expect(live[0].textContent).toMatch(/Friday, March 19, 2027: 2 events$/);
    const reserved = screen.getByRole("gridcell", { name: /Sunday, March 28, 2027/ });
    fireEvent.keyDown(reserved, { key: "Enter" });
    expect(live.map((el) => el.textContent).some((t) => /Sunday, March 28, 2027: .*Reserved/.test(t ?? ""))).toBe(true);
  });

  it("announces a filter change once, with the count", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    fireEvent.change(screen.getByLabelText("Ministry"), { target: { value: screen.getByRole("option", { name: "Youth" }).getAttribute("value") } });
    const live = Array.from(document.querySelectorAll("[aria-live]"));
    expect(live).toHaveLength(1);
    expect(live[0].textContent).toMatch(/^\d+ events? shown\. /);
  });
});

describe("CalendarView birthdays", () => {
  const NAME = "Sis. Monique";
  const choose = (name: RegExp) => fireEvent.keyDown(screen.getByRole("gridcell", { name }), { key: "Enter" });

  it("counts birthdays in the cell label", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    expect(screen.getByRole("gridcell", { name: /Monday, March 15, 2027/ }).getAttribute("aria-label")).toBe(
      "Monday, March 15, 2027, no events, 1 birthday",
    );
  });

  it("says birthday to a screen reader on the chip, since the title is the name alone", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    choose(/Monday, March 15, 2027/);
    const panel = screen.getByRole("region", { name: "Monday, March 15, 2027" });
    expect(panel.textContent).not.toMatch(/Happy Birthday/);
    expect((panel.querySelector("[data-birthday-chip]") as HTMLElement).textContent).toBe("Sis. Monique, birthday");
  });

  it("keeps the key under the grid at every width, with the birthday mark explained", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    const key = screen.getByRole("list", { name: "Calendar key" });
    expect(key.className).not.toMatch(/(^|\s)(hidden|sm:hidden|max-lg:hidden)(\s|$)/);
    const birthday = within(key).getByText("Staff birthday").closest("li") as HTMLElement;
    expect(birthday.className).not.toMatch(/\bhidden\b/);
    expect(screen.getByRole("grid").compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("lists the birthday chip in the day panel, with no empty state on a birthday-only day", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    choose(/Monday, March 15, 2027/);
    const panel = screen.getByRole("region", { name: "Monday, March 15, 2027" });
    expect(within(panel).getByText(NAME)).toBeTruthy();
    expect(within(panel).queryByText("Nothing on this day")).toBeNull();
  });

  it("says the birthday in the day summary and leaves it out of the events count", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    choose(/Monday, March 15, 2027/);
    const live = document.querySelector("[aria-live]") as HTMLElement;
    // The default filters hide declined events; birthdays never count.
    const events = filterItems(previewMonth().items, {}).length;
    expect(live.textContent).toBe(`${events} events shown. Monday, March 15, 2027: no events, 1 birthday`);
    choose(/Saturday, March 6, 2027/);
    expect(live.textContent).toMatch(/Saturday, March 6, 2027: \d+ events, 1 birthday$/);
  });

  it("lists birthdays in the agenda under their day, kept when a filter hides events", () => {
    render(<CalendarView screen={previewMonth()} view="agenda" />);
    const day = screen.getByRole("region", { name: "Monday, March 15, 2027" });
    expect(within(day).getByText(NAME)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ministry"), { target: { value: screen.getByRole("option", { name: "Youth" }).getAttribute("value") } });
    expect(screen.getByText(NAME)).toBeTruthy();
    const live = document.querySelector("[aria-live]") as HTMLElement;
    expect(live.textContent).toMatch(/^\d+ events? shown$/);
  });

  it("says no events match a ministry filter, and still lists that month's birthdays", () => {
    // A ministry with nothing on the calendar this month.
    const month = previewMonth();
    const prayer = { id: "00000000-0000-4000-8000-000000000999", name: "Prayer" };
    render(<CalendarView screen={{ ...month, ministries: [...month.ministries, prayer] }} view="agenda" />);
    const option = screen.getByRole("option", { name: "Prayer" });
    fireEvent.change(screen.getByLabelText("Ministry"), { target: { value: option.getAttribute("value") } });
    expect(screen.getByText("No events match in March 2027")).toBeTruthy();
    expect(screen.getByText("Try another month or clear the filters.")).toBeTruthy();
    expect(screen.getByText(NAME)).toBeTruthy();
  });

  it("with no filter on, a birthdays-only month says no events and never mentions filters", () => {
    render(<CalendarView screen={{ ...previewMonth(), items: [] }} view="agenda" />);
    expect(screen.getByText("No events in March 2027")).toBeTruthy();
    expect(screen.getByText("Try another month.")).toBeTruthy();
    expect(screen.queryByText(/match|filters/)).toBeNull();
    expect(screen.getByText(NAME)).toBeTruthy();
  });

  it("with no filter on, an empty month suggests another month only", () => {
    render(<CalendarView screen={{ ...previewMonth(), items: [], birthdays: [] }} view="agenda" />);
    expect(screen.getByText("Nothing on the calendar in March 2027")).toBeTruthy();
    expect(screen.getByText("Try another month.")).toBeTruthy();
    expect(screen.queryByText(/clear the filters/)).toBeNull();
  });

  it("guard: with a filter on, an empty month suggests clearing the filters", () => {
    const month = previewMonth();
    const prayer = { id: "00000000-0000-4000-8000-000000000999", name: "Prayer" };
    render(<CalendarView screen={{ ...month, birthdays: [], ministries: [...month.ministries, prayer] }} view="agenda" />);
    fireEvent.change(screen.getByLabelText("Ministry"), {
      target: { value: screen.getByRole("option", { name: "Prayer" }).getAttribute("value") },
    });
    expect(screen.getByText("Nothing on the calendar in March 2027")).toBeTruthy();
    expect(screen.getByText("Try another month or clear the filters.")).toBeTruthy();
  });

  it("renders the chip as text, never a link, with a decorative mark", () => {
    render(<CalendarView screen={previewMonth()} view="month" />);
    choose(/Monday, March 15, 2027/);
    const chips = screen.getAllByText(NAME);
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      const box = chip.closest("[data-birthday-chip]") as HTMLElement;
      expect(box).toBeTruthy();
      expect(box.closest("a")).toBeNull();
      expect(box.querySelector("a")).toBeNull();
      expect(box.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
