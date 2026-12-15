// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanContent } from "@/lib/portal/plans/content";
import type { PlanCommentView, PlanDetail, PlanSnapshotView, PlanViewer } from "@/lib/portal/plans/detail";

vi.mock("@/lib/portal/plans/actions", () => ({ addPlanComment: vi.fn(), resolvePlanComment: vi.fn(), finalizePlan: vi.fn(), reopenPlan: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { PlanReader } = await import("./PlanReader");
const { fullPlan } = await import("@/lib/portal/plans/fixtures/fullPlan");

const M = "22222222-2222-4222-8222-222222222222";

const reviewer: PlanViewer = {
  id: "r1",
  canEdit: false,
  canSubmit: false,
  canEnter: false,
  canSubmitAsEntry: false,
  submitsPlan: false,
  needsSecondSignIn: false,
  canReview: true,
  canFinalize: false,
  canReopen: false,
  leadIds: ["u1"],
};
const lead: PlanViewer = { ...reviewer, id: "u1", canEdit: true, canSubmit: true, submitsPlan: true, canReview: false };

const snapshot = (content: PlanContent, over: Partial<PlanSnapshotView> = {}): PlanSnapshotView => ({
  id: "33333333-3333-4333-8333-333333333333",
  number: 1,
  round: "initial",
  submittedAt: "2026-12-20T15:00:00Z",
  content,
  enteredForMinistry: false,
  submittedByName: "Grace Ellis",
  ...over,
});

const plan = (over: Partial<PlanDetail> = {}): PlanDetail => ({
  ministryId: M,
  name: "Youth",
  writesPlan: true,
  round: "initial",
  reviewState: "with_reviewers",
  revision: 2,
  draftSavedAt: null,
  content: {},
  latestSnapshot: snapshot(fullPlan),
  comments: [],
  viewer: reviewer,
  dates: { set: false, lines: ["Dates to come from Operations"] },
  ...over,
});

const section = (title: RegExp) => screen.getByRole("region", { name: title });

const comment = (over: Partial<PlanCommentView>): PlanCommentView => ({
  id: "c1",
  section: 1,
  parentId: null,
  kind: "comment",
  discussedOn: null,
  body: "A comment",
  authorId: "r1",
  authorName: "Patrick Taylor",
  createdAt: "2026-12-21T15:00:00Z",
  resolvedAt: null,
  ...over,
});

afterEach(cleanup);

describe("PlanReader", () => {
  it("shows the snapshot’s answers, not the draft’s, when they differ", () => {
    render(<PlanReader plan={plan({ content: { leader: "Draft leader" }, latestSnapshot: snapshot({ leader: "Submitted leader" }) })} />);
    expect(screen.getByText("Submitted leader")).toBeTruthy();
    expect(screen.queryByText("Draft leader")).toBeNull();
  });

  it("lets a reviewer view the current draft while the plan is being revised", () => {
    render(<PlanReader plan={plan({ reviewState: "revising", content: { leader: "Draft leader" }, latestSnapshot: snapshot({ leader: "Submitted leader" }) })} />);
    fireEvent.click(screen.getByRole("button", { name: "View current draft" }));
    expect(screen.getByText("Draft leader")).toBeTruthy();
    expect(screen.queryByText("Submitted leader")).toBeNull();
  });

  it("offers no draft toggle unless the plan is being revised", () => {
    render(<PlanReader plan={plan()} />);
    expect(screen.queryByRole("button", { name: "View current draft" })).toBeNull();
  });

  it("shows budget lines in dollars with the total, and the budget note", () => {
    render(<PlanReader plan={plan()} />);
    const budget = section(/^7\. Budget/);
    expect(within(budget).getByText("$1,200.50")).toBeTruthy();
    expect(within(budget).getByText("$150.00")).toBeTruthy();
    expect(within(budget).getByText("$1,350.50")).toBeTruthy();
    expect(within(budget).getByText("August")).toBeTruthy();
    expect(within(budget).getByText("Reuse last year’s banners")).toBeTruthy();
    expect(within(budget).getByText("Listing a cost here doesn’t mean it’s approved.")).toBeTruthy();
  });

  it("shows free-text dates as written and the Word form fields", () => {
    render(<PlanReader plan={plan()} />);
    expect(within(section(/^3\. Top Three/)).getByText("2027-09-30")).toBeTruthy();
    expect(within(section(/^3\. Top Three/)).getByText("End of June")).toBeTruthy();
    const events = section(/^8\. Major Events/);
    expect(within(events).getByText("Saturday, August 14, 11 a.m., church parking lot")).toBeTruthy();
    expect(within(events).getByText("30 days out")).toBeTruthy();
    expect(within(section(/^5\. Rolling/)).getByText("Approved")).toBeTruthy();
    expect(within(section(/^1\. Ministry Profile/)).getByText("January 4, 2027")).toBeTruthy();
  });

  it("doesn’t show questions a No hides", () => {
    render(<PlanReader plan={plan({ latestSnapshot: snapshot({ ...fullPlan, spending: "No", events: "No" }) })} />);
    expect(screen.queryByText("Proposed budget items")).toBeNull();
    expect(screen.queryByText("List proposed major events/initiatives")).toBeNull();
  });

  it("counts each section’s unresolved top-level comments", () => {
    const comments = [
      comment({ id: "c1" }),
      comment({ id: "c2" }),
      comment({ id: "c3", parentId: "c1" }),
      comment({ id: "c4", kind: "offline_note", discussedOn: "2027-01-05" }),
      comment({ id: "c5", resolvedAt: "2026-12-22T15:00:00Z" }),
      comment({ id: "c6", section: 2 }),
    ];
    render(<PlanReader plan={plan({ comments })} />);
    expect(within(section(/^1\. Ministry Profile/)).getByText("2 open comments")).toBeTruthy();
    expect(within(section(/^2\. Ministry Purpose/)).getByText("1 open comment")).toBeTruthy();
  });

  it("a reviewer sees Add an offline note, and a member doesn’t", () => {
    render(<PlanReader plan={plan()} />);
    expect(screen.getAllByRole("button", { name: "Add an offline note" }).length).toBe(11);
    cleanup();
    render(<PlanReader plan={plan({ viewer: lead })} />);
    expect(screen.queryByRole("button", { name: "Add an offline note" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Add a comment" }).length).toBe(11);
  });

  it("a Final plan shows the Locked banner and no comment forms", () => {
    render(<PlanReader plan={plan({ round: "final", viewer: { ...reviewer, canReview: false, canReopen: true }, comments: [comment({})] })} />);
    expect(screen.getByText("This plan is Final. Ask the pastor if it needs to change.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add a comment" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add an offline note" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reopen plan" })).toBeTruthy();
  });

  it("shows one plain-words status pill", () => {
    render(<PlanReader plan={plan({ round: "initial", reviewState: "revising" })} />);
    expect(screen.getByText("Revising initial plan")).toBeTruthy();
    expect(screen.queryByText("Revising")).toBeNull();
  });

  it("gives a Final plan's locked banner the navy block with a gold rule", () => {
    render(<PlanReader plan={plan({ round: "final" })} />);
    const banner = screen.getByText("This plan is Final. Ask the pastor if it needs to change.");
    expect(banner.className).toMatch(/bg-navy/);
    expect(banner.className).toMatch(/border-gold/);
  });

  it("tells the approver how many comments are still open", () => {
    const comments = [comment({ id: "a" }), comment({ id: "b", resolvedAt: "2026-12-22T15:00:00Z" }), comment({ id: "c", section: 2 })];
    render(<PlanReader plan={plan({ viewer: { ...reviewer, canFinalize: true }, comments })} />);
    expect(screen.getByText("2 comments are still open.")).toBeTruthy();
  });

  it("shows a measure's target under its own heading, without repeating the label", () => {
    render(<PlanReader plan={plan()} />);
    const tenth = section(/^10\. Reporting/);
    expect(within(tenth).getAllByText("Budget/resource target")).toHaveLength(1);
    expect(within(tenth).getByText("Stay within budget")).toBeTruthy();
    expect(within(tenth).getAllByText("Review frequency").length).toBeGreaterThan(0);
  });

  it("shows Mark Final only to someone who can finalize", () => {
    render(<PlanReader plan={plan()} />);
    expect(screen.queryByRole("button", { name: "Mark Final" })).toBeNull();
    cleanup();
    render(<PlanReader plan={plan({ viewer: { ...reviewer, canFinalize: true } })} />);
    expect(screen.getByRole("button", { name: "Mark Final" })).toBeTruthy();
  });

  it("says so when nothing has been submitted yet", () => {
    render(<PlanReader plan={plan({ round: "not_started", reviewState: "draft", latestSnapshot: null })} />);
    expect(screen.getByText("This plan hasn’t been submitted yet.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^1\. Ministry Profile/ })).toBeNull();
  });

  it("gives a writer the Edit draft and View submitted plan tabs", () => {
    render(<PlanReader plan={plan({ viewer: lead })} />);
    const tabs = screen.getByRole("navigation", { name: "Plan views" });
    expect(within(tabs).getByRole("link", { name: "Edit draft" }).getAttribute("href")).toBe(`/portal/plans/${M}`);
    const current = within(tabs).getByRole("link", { name: "View submitted plan" });
    expect(current.getAttribute("aria-current")).toBe("page");
  });

  it("shows no tabs to a reviewer", () => {
    render(<PlanReader plan={plan()} />);
    expect(screen.queryByRole("navigation", { name: "Plan views" })).toBeNull();
  });

  // Carried over from the placeholder (Task 10).
  it("says who entered the latest round from the Word form", () => {
    render(<PlanReader plan={plan({ latestSnapshot: snapshot(fullPlan, { enteredForMinistry: true, submittedByName: "Grace Admin" }) })} />);
    expect(screen.getByText("Entered by Grace Admin from the Word form")).toBeTruthy();
  });

  it("says nothing about the Word form when the lead submitted it", () => {
    render(<PlanReader plan={plan()} />);
    expect(screen.queryByText(/from the Word form/)).toBeNull();
  });

  it("asks an admin at aal1 to finish two-step sign-in before entering, and links to it", () => {
    render(<PlanReader plan={plan({ viewer: { ...reviewer, needsSecondSignIn: true } })} />);
    expect(screen.getByText(/Finish two-step sign-in to enter this plan from its Word form\./)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Verify my code" });
    expect(link.getAttribute("href")).toBe(`/portal/security/verify?next=${encodeURIComponent(`/portal/plans/${M}`)}`);
  });

  it("shows no two-step prompt to anyone else", () => {
    render(<PlanReader plan={plan()} />);
    expect(screen.queryByText(/two-step/)).toBeNull();
  });

  it("offers an admin who can enter the Enter from Word form link", () => {
    render(<PlanReader plan={plan({ viewer: { ...reviewer, canEnter: true, canSubmitAsEntry: true, submitsPlan: true } })} />);
    expect(screen.getByRole("link", { name: "Enter from Word form" }).getAttribute("href")).toBe(`/portal/plans/${M}?mode=enter`);
  });

  it("offers no Enter link to anyone who can’t enter", () => {
    render(<PlanReader plan={plan()} />);
    expect(screen.queryByRole("link", { name: "Enter from Word form" })).toBeNull();
  });

  it("shows a saved, unsubmitted draft with the gold Draft in progress pill", () => {
    render(<PlanReader plan={plan({ round: "not_started", reviewState: "draft", draftSavedAt: "2026-12-20T15:00:00Z", latestSnapshot: null })} />);
    expect(screen.getByText("Draft in progress").className).toMatch(/bg-gold/);
  });
});
