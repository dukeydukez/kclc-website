// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { buildMonthExport } from "@/lib/portal/calendar/month-export";
import type { CalendarEventRow } from "@/lib/portal/calendar/view";
import { PrintCalendar } from "./PrintCalendar";

afterEach(cleanup);

const NOW = new Date("2027-01-01T15:00:00Z");
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const MAIN = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";

const row = (over: Partial<CalendarEventRow>): CalendarEventRow => ({
  id: "e1",
  title: "Youth games night",
  notes: null,
  starts_at: "2027-01-15T00:00:00Z",
  ends_at: "2027-01-15T02:00:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: YOUTH,
  location_id: MAIN,
  support_teams: [],
  priority: null,
  owner_id: "p1",
  ...over,
});

// Nine events on Sunday, January 10, 2027, at 9, 10 ... 5 PM.
const busyDay = Array.from({ length: 9 }, (_, i) =>
  row({
    id: `b${i}`,
    title: `Session ${i + 1}`,
    starts_at: `2027-01-10T${String(14 + i).padStart(2, "0")}:00:00Z`,
    ends_at: `2027-01-10T${String(15 + i).padStart(2, "0")}:00:00Z`,
  }),
);

const exp = buildMonthExport(
  {
    events: [
      row({
        id: "sun",
        title: "Sunday service",
        notes: "Worship: Team A\nUsher: Marcia",
        starts_at: "2027-01-03T16:00:00Z",
        ends_at: "2027-01-03T18:00:00Z",
      }),
      row({
        id: "lead",
        title: "Elders meeting",
        visibility: "leadership",
        starts_at: "2027-01-05T00:00:00Z",
        ends_at: "2027-01-05T01:00:00Z",
      }),
      row({ id: "prop", title: "Games night", status: "proposed" }),
      row({ id: "fast", title: "Consecration Fast", all_day: true, starts_at: "2027-01-04T05:00:00Z", ends_at: "2027-01-11T05:00:00Z" }),
      ...busyDay,
    ],
    ministries: [{ id: YOUTH, name: "Youth" }],
    locations: [{ id: MAIN, name: "Main church area", bookable: true }],
    birthdays: [
      {
        id: "p1",
        fullName: "Marcia Brown",
        preferredName: null,
        month: 1,
        day: 20,
      },
    ],
    siteUrl: "",
  },
  "2027-01",
  {},
  NOW,
);

const renderIt = () => render(<PrintCalendar exp={exp} printedOn="January 1, 2027" backHref="/portal/calendar?month=2027-01" />);

describe("PrintCalendar", () => {
  it("titles the month and warns that leadership-only events are inside", () => {
    renderIt();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("January 2027");
    expect(screen.getAllByText("Printed January 1, 2027 · Staff only. Contains leadership-only events. Don’t forward.").length).toBeGreaterThan(0);
  });

  it("signs off as staff only when nothing is leadership-only", () => {
    const staffOnly = { ...exp, events: exp.events.filter((e) => !e.leadershipOnly) };
    render(<PrintCalendar exp={staffOnly} printedOn="January 1, 2027" backHref="/portal/calendar" />);
    expect(screen.getAllByText("Printed January 1, 2027 · Staff only.").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Don’t forward/)).toBeNull();
    expect(document.querySelector("[data-audience-notice]")?.textContent).toBe("Staff only.");
  });

  it("warns in page 1's header too, for browsers that don't print margin footers", () => {
    renderIt();
    const notice = document.querySelector("[data-audience-notice]") as HTMLElement;
    expect(notice.textContent).toBe("Staff only. Contains leadership-only events. Don’t forward.");
    expect(notice.closest("header")).toBeTruthy();
    expect(notice.closest(".print\\:hidden")).toBeNull();
    expect(notice.className).toMatch(/\btext-burgundy\b/);
  });

  it("puts the running header, footer and page count in every page's margins", () => {
    const { container } = renderIt();
    const css = container.querySelector("style")?.textContent ?? "";
    expect(css).toContain("@page calendar-month");
    expect(css).toContain('@top-left { content: "KCLC Staff Calendar · January 2027"');
    expect(css).toContain(`@bottom-left { content: "Printed January 1, 2027 · Staff only. Contains leadership-only events. Don’t forward."`);
    expect(css).toContain('content: "p. " counter(page) " of " counter(pages)');
    // Page 1's title block already names the month: no running head there.
    expect(css).toMatch(/@page calendar-month:first \{\s*@top-left \{ content: none; \}/);
  });

  it("draws a Sunday-first grid with each day's events, capped with a count of the rest", () => {
    renderIt();
    const grid = screen.getByRole("table", { name: "January 2027" });
    const heads = within(grid)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(heads[0]).toMatch(/Sun/);
    expect(heads[6]).toMatch(/Sat/);
    expect(within(grid).getAllByRole("row")).toHaveLength(7); // header + 6 weeks
    const busy = within(grid).getByRole("cell", { name: /^10\b/ });
    // Quieter weeks leave lines over, so this busy Sunday shows all nine sessions and no "+N more".
    expect(within(busy).getAllByRole("listitem")).toHaveLength(9);
    expect(busy.textContent).not.toContain("more");
    const sunday = within(grid).getByRole("cell", { name: /^3\b/ });
    expect(sunday.textContent).toContain("11 AM Sunday service");
    expect(sunday.className).toMatch(/\bbg-offwhite\b/);
    expect(within(grid).getByRole("cell", { name: /^4\b/ }).querySelector('abbr[title="Leadership only"]')?.textContent).toBe("L");
  });

  it("wraps entries instead of clipping them, and keeps a time with its title's first word", () => {
    renderIt();
    const grid = screen.getByRole("table", { name: "January 2027" });
    expect(grid.innerHTML).not.toMatch(/line-clamp|truncate|text-ellipsis/);
    const kept = within(grid).getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "11 AM Sunday");
    expect(kept.className).toMatch(/\bwhitespace-nowrap\b/);
  });

  it("lists multi-day events once in the running band, not in every cell", () => {
    renderIt();
    const band = screen.getByRole("region", { name: "Running this month" });
    expect(band.textContent).toBe("Running this monthConsecration Fast · January 4 – 10");
    const grid = screen.getByRole("table", { name: "January 2027" });
    expect(within(grid).queryByText(/Consecration Fast/)).toBeNull();
    const agenda = screen.getByRole("region", { name: "Day by day" });
    expect(within(agenda).getAllByText("Consecration Fast")).toHaveLength(1);
  });

  it("lists every event in the agenda, busy day included, with tags that don't rely on colour", () => {
    renderIt();
    const agenda = screen.getByRole("region", { name: "Day by day" });
    for (let i = 1; i <= 9; i += 1) expect(within(agenda).getByText(`Session ${i}`)).toBeTruthy();
    const elders = within(agenda).getByText("Elders meeting").closest("article") as HTMLElement;
    expect(elders.textContent).toContain("Leadership only");
    const games = within(agenda).getByText("Games night").closest("article") as HTMLElement;
    expect(games.textContent).toContain("Proposed");
    expect(games.textContent).toContain("Youth · Main church area");
    expect(within(agenda).getByRole("heading", { name: "Sunday, January 3, 2027" })).toBeTruthy();
    expect(within(agenda).getByText(/Marcia Brown/)).toBeTruthy();
  });

  it("keeps the notes' line breaks (Sunday rosters)", () => {
    renderIt();
    const notes = screen.getByText((_, el) => el?.textContent === "Worship: Team A\nUsher: Marcia" && el.tagName === "P");
    expect(notes.className).toMatch(/whitespace-pre-line/);
  });

  it("offers print and a way back, both hidden on paper", () => {
    renderIt();
    const print = screen.getByRole("button", { name: "Print or save as PDF" });
    const back = screen.getByRole("link", { name: "Back to calendar" });
    expect(back.getAttribute("href")).toBe("/portal/calendar?month=2027-01");
    expect(print.closest(".print\\:hidden")).toBeTruthy();
    expect(back.closest(".print\\:hidden")).toBeTruthy();
    const hint = screen.getByText("Letter, landscape. Choose Save as PDF in the print dialog to keep a copy.");
    expect(hint.closest(".print\\:hidden")).toBeTruthy();
  });
});
