// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { previewMonth } from "@/app/portal/preview/calendar/fixtures";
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
    expect(items).toEqual(["Approved event", "Proposed event", "Reserved date"]);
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
