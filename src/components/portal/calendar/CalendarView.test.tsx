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
