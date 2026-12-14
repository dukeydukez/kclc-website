// @vitest-environment jsdom
// D7: the view tabs stay on one row at 390 px without losing the queue count.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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

  it("shows neither on the approval queue", () => {
    render(<CalendarHeader {...props} tab="queue" />);
    expect(screen.queryByText(/theme:/)).toBeNull();
    expect(screen.queryByRole("list", { name: "2027 priorities" })).toBeNull();
  });
});
