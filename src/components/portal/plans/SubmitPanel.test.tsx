// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MissingAnswer } from "@/lib/portal/plans/readiness";
import { SubmitPanel } from "./SubmitPanel";

const missing: MissingAnswer[] = [
  { section: 3, questionId: "goal2.goal", label: "Goal 2" },
  { section: 1, questionId: "leader", label: "Ministry leader" },
  { section: 3, questionId: "goal2.measure", label: "How will Goal 2 be measured?" },
];

const base = {
  round: "not_started" as const,
  submitter: true,
  canSubmit: true,
  missing: [] as MissingAnswer[],
  pending: false,
  onJump: vi.fn(),
  onSubmit: vi.fn(),
};

afterEach(cleanup);

describe("SubmitPanel", () => {
  it("disables the button and lists each missing answer as a link", () => {
    const onJump = vi.fn();
    render(<SubmitPanel {...base} missing={missing} onJump={onJump} />);
    expect(screen.getByText("Still to answer before you submit")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Submit initial plan" }) as HTMLButtonElement).disabled).toBe(true);
    const link = screen.getByRole("link", { name: "How will Goal 2 be measured?", hidden: true });
    expect(link.getAttribute("href")).toBe("#q-goal2-measure");
    expect(screen.getByRole("link", { name: "Ministry leader", hidden: true })).toBeTruthy();
    fireEvent.click(link);
    expect(onJump).toHaveBeenCalledWith(missing[2]);
  });

  it("leads with a count and the first open section, then groups the links by section, collapsed", () => {
    const { container } = render(<SubmitPanel {...base} missing={missing} />);
    expect(screen.getByText("3 answers to go. Start with section 1.")).toBeTruthy();
    const groups = [...container.querySelectorAll("details")];
    expect(groups.map((d) => d.querySelector("summary span:last-child")?.textContent)).toEqual([
      "1. Ministry Profile & Leadership · 1 to answer",
      "3. Top Three Ministry Goals · 2 to answer",
    ]);
    expect(groups.every((d) => !d.open)).toBe(true);
    expect([...groups[1].querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Goal 2", "How will Goal 2 be measured?"]);
  });

  it("says one answer in the singular", () => {
    render(<SubmitPanel {...base} missing={missing.slice(1, 2)} />);
    expect(screen.getByText("1 answer to go. Start with section 1.")).toBeTruthy();
  });

  it("puts the submit button above the grouped list", () => {
    const { container } = render(<SubmitPanel {...base} missing={missing} />);
    const button = screen.getByRole("button", { name: "Submit initial plan" });
    const list = container.querySelector("details")!;
    expect(button.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("gives every link and summary a 44 px tap target", () => {
    const { container } = render(<SubmitPanel {...base} missing={missing} />);
    for (const el of container.querySelectorAll("summary, details a")) expect(el.className).toMatch(/min-h-11/);
  });

  it("reads Submit initial plan when Not started and Submit revised plan afterwards", () => {
    const { rerender } = render(<SubmitPanel {...base} />);
    const first = screen.getByRole("button", { name: "Submit initial plan" }) as HTMLButtonElement;
    expect(first.disabled).toBe(false);
    rerender(<SubmitPanel {...base} round="initial" />);
    expect(screen.getByRole("button", { name: "Submit revised plan" })).toBeTruthy();
    rerender(<SubmitPanel {...base} round="revised" />);
    expect(screen.getByRole("button", { name: "Submit revised plan" })).toBeTruthy();
  });

  it("shows members who aren’t leads the lead-only hint instead of the button", () => {
    render(<SubmitPanel {...base} submitter={false} canSubmit={false} />);
    expect(screen.getByText("Your ministry lead submits the plan.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Submit/ })).toBeNull();
  });

  it("calls onSubmit when ready", () => {
    const onSubmit = vi.fn();
    render(<SubmitPanel {...base} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit initial plan" }));
    expect(onSubmit).toHaveBeenCalled();
  });

  it("shows an admin entering the plan the button, not the lead-only hint", () => {
    render(<SubmitPanel {...base} submitter canSubmit />);
    expect(screen.getByRole("button", { name: "Submit initial plan" })).toBeTruthy();
    expect(screen.queryByText("Your ministry lead submits the plan.")).toBeNull();
  });
});
