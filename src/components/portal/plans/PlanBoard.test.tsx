// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanBoard as Board, PlanBoardRow } from "@/lib/portal/plans/view";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});

const { PlanBoard, PlansScreen } = await import("./PlanBoard");

const YOUTH = "22222222-2222-4222-8222-222222222222";
const WORSHIP = "33333333-3333-4333-8333-333333333333";

const row = (over: Partial<PlanBoardRow> = {}): PlanBoardRow => ({
  ministryId: YOUTH,
  name: "Youth",
  round: "initial",
  reviewState: "with_reviewers",
  label: "Initial plan with reviewers",
  lastSubmittedAt: "2026-12-20T15:00:00Z",
  openComments: 3,
  budgetCents: 125050,
  late: false,
  progress: progressOf([1, 2, 3, 4]),
  draftSavedAt: null,
  canEnter: false,
  ...over,
});

const board = (over: Partial<Board> = {}): Board => ({
  dates: { set: true, lines: ["Initial plans due January 11, 2027", "Board sign-off March 7, 2027"] },
  rows: [row()],
  ...over,
});

afterEach(cleanup);

/** Progress with these section numbers done, out of ten. */
function progressOf(done: number[]) {
  const sections = Array.from({ length: 10 }, (_, i) => done.includes(i + 1));
  return { done: done.length, total: 10, sections };
}

describe("PlansScreen", () => {
  it("is headed 2027 ministry plans", () => {
    render(<PlansScreen board={board()} />);
    expect(screen.getByRole("heading", { level: 1, name: "2027 ministry plans" })).toBeTruthy();
  });

  it("shows the load error without a board", () => {
    render(<PlansScreen error="We couldn’t load the plans." />);
    expect(screen.getByRole("alert").textContent).toBe("We couldn’t load the plans.");
    expect(screen.queryByRole("list", { name: "Ministry plans" })).toBeNull();
  });
});

describe("PlanBoard", () => {
  it("shows the dates block, or Dates to come from Operations", () => {
    render(<PlanBoard board={board()} />);
    const dates = screen.getByRole("list", { name: "Plan dates" });
    expect(within(dates).getByText("Initial plans due January 11, 2027")).toBeTruthy();
    expect(within(dates).getByText("Board sign-off March 7, 2027")).toBeTruthy();
    cleanup();
    render(<PlanBoard board={board({ dates: { set: false, lines: ["Dates to come from Operations"] } })} />);
    expect(screen.getByText("Dates to come from Operations")).toBeTruthy();
  });

  it("shows one row per ministry with its label, last submitted date, open comments and budget", () => {
    render(<PlanBoard board={board({ rows: [row(), row({ ministryId: WORSHIP, name: "Worship", openComments: 1, budgetCents: null })] })} />);
    const list = screen.getByRole("list", { name: "Ministry plans" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    const youth = items[0];
    const name = within(youth).getByRole("link", { name: "Youth" });
    expect(name.getAttribute("href")).toBe(`/portal/plans/${YOUTH}`);
    expect(name.className).toMatch(/\bmin-h-11\b/);
    expect(within(youth).getByText("Initial plan with reviewers")).toBeTruthy();
    expect(within(youth).getByText("Last submitted December 20, 2026")).toBeTruthy();
    expect(within(youth).getByText("3 open comments")).toBeTruthy();
    expect(within(youth).getByText("Budget $1,250.50")).toBeTruthy();
    expect(within(items[1]).getByText("1 open comment")).toBeTruthy();
    expect(within(items[1]).queryByText(/^Budget/)).toBeNull();
    expect(within(items[1]).getByText("No budget yet")).toBeTruthy();
  });

  it("says No open comments and No budget instead of zeros", () => {
    render(<PlanBoard board={board({ rows: [row({ openComments: 0, budgetCents: 0 })] })} />);
    expect(screen.getByText("No open comments")).toBeTruthy();
    expect(screen.getByText("No budget")).toBeTruthy();
    expect(screen.queryByText("No budget yet")).toBeNull();
    expect(screen.queryByText(/\$0\.00/)).toBeNull();
  });

  it("says No budget yet only when nothing has been submitted", () => {
    render(<PlanBoard board={board({ rows: [row({ budgetCents: null })] })} />);
    expect(screen.getByText("No budget yet")).toBeTruthy();
  });

  it("puts the status pill above the ministry name, and marks a Final plan with the navy and gold pill", () => {
    render(<PlanBoard board={board({ rows: [row({ round: "final", reviewState: "with_reviewers", label: "Final" })] })} />);
    const item = within(screen.getByRole("list", { name: "Ministry plans" })).getByRole("listitem");
    const pill = within(item).getByText("Final");
    const name = within(item).getByRole("heading", { name: "Youth" });
    expect(pill.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pill.className).toMatch(/bg-navy/);
    expect(pill.className).toMatch(/ring-gold/);
  });

  it("says Not submitted yet and marks a late plan Late in words", () => {
    render(
      <PlanBoard
        board={board({ rows: [row({ round: "not_started", reviewState: "draft", label: "Not started", lastSubmittedAt: null, late: true })] })}
      />,
    );
    expect(screen.getByText("Not submitted yet")).toBeTruthy();
    expect(screen.getByText("Late")).toBeTruthy();
  });

  it("has no Late marker on a plan that isn't late", () => {
    render(<PlanBoard board={board()} />);
    expect(screen.queryByText("Late")).toBeNull();
  });

  it("links Enter from Word form only on rows the viewer can enter", () => {
    render(<PlanBoard board={board({ rows: [row({ canEnter: true }), row({ ministryId: WORSHIP, name: "Worship" })] })} />);
    const links = screen.getAllByRole("link", { name: /Enter from Word form/ });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe(`/portal/plans/${YOUTH}?mode=enter`);
    expect(links[0].textContent).toContain("Youth");
  });

  it("has no Admin switches: Writes a 2027 plan stays in Admin", () => {
    render(<PlanBoard board={board({ rows: [row({ canEnter: true })] })} />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Writes a 2027 plan")).toBeNull();
  });

  it("shows an empty state when no ministry writes a plan", () => {
    render(<PlanBoard board={board({ rows: [] })} />);
    expect(screen.getByText("No ministries write a 2027 plan yet.")).toBeTruthy();
  });
});

describe("PlanBoard progress", () => {
  afterEach(cleanup);

  it("shows how many sections are done as a bar and in words", () => {
    render(<PlanBoard board={board({ rows: [row({ round: "not_started", reviewState: "draft", label: "Draft in progress", lastSubmittedAt: null, progress: progressOf([1]), draftSavedAt: "2026-12-15T14:30:00Z" })] })} />);
    const bar = screen.getByRole("progressbar", { name: "Youth plan progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
    expect(bar.getAttribute("aria-valuemax")).toBe("10");
    expect(bar.getAttribute("aria-valuetext")).toBe("1 of 10 sections done. Still to do: sections 2 to 10.");
    expect(screen.getByText("1 of 10 sections done")).toBeTruthy();
    expect(screen.getByText(/Draft saved December 15, 2026/)).toBeTruthy();
    expect(screen.getByText("Draft in progress")).toBeTruthy();
  });

  it("shows a Final plan as a full bar, with the count in regular weight", () => {
    render(<PlanBoard board={board({ rows: [row({ round: "final", label: "Final", progress: progressOf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) })] })} />);
    const bar = screen.getByRole("progressbar", { name: "Youth plan progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("10");
    expect(screen.getByText("10 of 10 sections done").className).not.toMatch(/font-semibold/);
  });

  it("sets an unfinished count in semibold navy", () => {
    render(<PlanBoard board={board({ rows: [row({ progress: progressOf([1, 2, 3, 4]) })] })} />);
    const words = screen.getByText("4 of 10 sections done");
    expect(words.className).toMatch(/font-semibold/);
    expect(words.className).toMatch(/text-navy/);
  });

  it("gives Draft in progress its own gold pill, apart from Not started", () => {
    render(
      <PlanBoard
        board={board({
          rows: [
            row({ ministryId: "a", name: "Media", round: "not_started", label: "Draft in progress", lastSubmittedAt: null, draftSavedAt: "2026-12-15T14:30:00Z" }),
            row({ ministryId: "b", name: "Prayer", round: "not_started", label: "Not started", lastSubmittedAt: null, draftSavedAt: null }),
          ],
        })}
      />,
    );
    expect(screen.getByText("Draft in progress").className).toMatch(/bg-gold/);
    expect(screen.getByText("Not started").className).not.toMatch(/bg-gold/);
  });

  it("draws one segment per section, lit only for the sections that are done", () => {
    render(<PlanBoard board={board({ rows: [row({ progress: progressOf([1, 3]) })] })} />);
    const segments = [...screen.getByRole("progressbar").children];
    expect(segments).toHaveLength(10);
    expect(segments.map((s) => s.getAttribute("data-done"))).toEqual(["true", "false", "true", ...Array(7).fill("false")]);
    // Empty segments keep a navy outline so they show against the white card.
    expect(segments[1].className).toMatch(/ring-navy/);
    expect(segments[0].className).toMatch(/bg-navy/);
  });

  it("tells a screen reader which sections are still to do, in ranges", () => {
    const valueOf = (done: number[]) => {
      cleanup();
      render(<PlanBoard board={board({ rows: [row({ progress: progressOf(done) })] })} />);
      return screen.getByRole("progressbar").getAttribute("aria-valuetext");
    };
    expect(valueOf([1, 3])).toBe("2 of 10 sections done. Still to do: sections 2 and 4 to 10.");
    expect(valueOf([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe("9 of 10 sections done. Still to do: section 10.");
    expect(valueOf([2, 5])).toBe("2 of 10 sections done. Still to do: sections 1, 3 to 4 and 6 to 10.");
    // None or all done: the count says it.
    expect(valueOf([])).toBe("0 of 10 sections done");
    expect(valueOf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe("10 of 10 sections done");
  });
});

