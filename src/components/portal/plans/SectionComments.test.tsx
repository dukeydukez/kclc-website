// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanCommentView } from "@/lib/portal/plans/detail";

const addPlanComment = vi.fn();
const resolvePlanComment = vi.fn();
vi.mock("@/lib/portal/plans/actions", () => ({ addPlanComment, resolvePlanComment }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { SectionComments } = await import("./SectionComments");

const M = "22222222-2222-4222-8222-222222222222";
const S = "33333333-3333-4333-8333-333333333333";
const C1 = "44444444-4444-4444-8444-444444444441";

const comment = (over: Partial<PlanCommentView>): PlanCommentView => ({
  id: C1,
  section: 2,
  parentId: null,
  kind: "comment",
  discussedOn: null,
  body: "Say more about provision.",
  authorId: "r1",
  authorName: "Patrick Taylor",
  createdAt: "2026-12-21T15:00:00Z",
  resolvedAt: null,
  ...over,
});

const comments: PlanCommentView[] = [
  comment({}),
  comment({ id: "c2", parentId: C1, body: "Added a line on shared supplies.", authorId: "u1", authorName: "Grace Ellis" }),
  comment({ id: "c3", kind: "offline_note", discussedOn: "2027-01-05", body: "Agreed at the Board.", authorId: null, authorName: "Former staff" }),
  comment({ id: "c4", body: "Fixed typo.", resolvedAt: "2026-12-22T15:00:00Z" }),
];

const base = {
  ministryId: M,
  section: 2,
  label: "Ministry Purpose & 2027 Outcomes",
  snapshotId: S,
  viewerId: "r1",
  isLead: false,
  canComment: true,
  canNote: true,
  locked: false,
};

afterEach(() => {
  cleanup();
  addPlanComment.mockReset();
  resolvePlanComment.mockReset();
  refresh.mockReset();
});

describe("SectionComments", () => {
  it("counts unresolved top-level comments only, not replies, notes or resolved ones", () => {
    render(<SectionComments {...base} comments={comments} />);
    expect(screen.getByText("1 open comment")).toBeTruthy();
  });

  it("shows author, offline marker and replies, and hides resolved comments behind Show resolved", () => {
    render(<SectionComments {...base} comments={comments} />);
    expect(screen.getAllByText("Patrick Taylor").length).toBeGreaterThan(0);
    expect(screen.getByText("Former staff")).toBeTruthy();
    expect(screen.getByText("Discussed offline · January 5, 2027")).toBeTruthy();
    const thread = screen.getByText("Say more about provision.").closest("li") as HTMLElement;
    expect(within(thread).getByText("Added a line on shared supplies.")).toBeTruthy();
    const summary = screen.getByText("Show resolved (1)");
    expect(summary.closest("details")?.hasAttribute("open")).toBe(false);
    expect(within(summary.closest("details") as HTMLElement).getByText("Fixed typo.")).toBeTruthy();
  });

  it("submitting an empty comment shows the field error and doesn’t call the action", () => {
    render(<SectionComments {...base} comments={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a comment" }));
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    expect(screen.getByText("Write your comment first.")).toBeTruthy();
    expect(addPlanComment).not.toHaveBeenCalled();
  });

  it("posts a comment against the snapshot", async () => {
    addPlanComment.mockResolvedValue({ ok: true, message: "Comment added." });
    render(<SectionComments {...base} comments={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a comment" }));
    fireEvent.change(screen.getByLabelText("Your comment"), { target: { value: "Looks good." } });
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    expect(addPlanComment).toHaveBeenCalledWith({ ministryId: M, section: 2, parentId: null, snapshotId: S, body: "Looks good." });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("posts a reply under its comment", async () => {
    addPlanComment.mockResolvedValue({ ok: true, message: "Comment added." });
    render(<SectionComments {...base} comments={[comment({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    fireEvent.change(screen.getByLabelText("Your reply"), { target: { value: "Thanks." } });
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(addPlanComment).toHaveBeenCalledWith({ ministryId: M, section: 2, parentId: C1, snapshotId: S, body: "Thanks." });
  });

  it("records an offline note with the day it was discussed", () => {
    addPlanComment.mockResolvedValue({ ok: true, message: "Offline note added." });
    render(<SectionComments {...base} comments={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add an offline note" }));
    fireEvent.change(screen.getByLabelText("Date discussed"), { target: { value: "2027-01-05" } });
    fireEvent.change(screen.getByLabelText("What was discussed"), { target: { value: "Agreed to trim the budget." } });
    fireEvent.click(screen.getByRole("button", { name: "Save offline note" }));
    expect(addPlanComment).toHaveBeenCalledWith({
      ministryId: M,
      section: 2,
      parentId: null,
      snapshotId: S,
      body: "Agreed to trim the budget.",
      offline: { discussedOn: "2027-01-05" },
    });
  });

  it("moves focus into the comment form, and back to Add a comment on Cancel", () => {
    render(<SectionComments {...base} comments={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a comment" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Your comment"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add a comment" }));
  });

  it("moves focus to the date of an offline note, and back to its button after posting", async () => {
    addPlanComment.mockResolvedValue({ ok: true, message: "Offline note added." });
    render(<SectionComments {...base} comments={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add an offline note" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Date discussed"));
    fireEvent.change(screen.getByLabelText("What was discussed"), { target: { value: "Agreed." } });
    fireEvent.click(screen.getByRole("button", { name: "Save offline note" }));
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add an offline note" })));
  });

  it("moves focus into a reply, and back to its Reply button on Cancel", () => {
    render(<SectionComments {...base} comments={[comment({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Your reply"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Reply" }));
  });

  it("offers the offline note only to reviewers", () => {
    render(<SectionComments {...base} canNote={false} comments={[]} />);
    expect(screen.queryByRole("button", { name: "Add an offline note" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add a comment" })).toBeTruthy();
  });

  it("lets the author or the lead mark a comment resolved, and nobody else", () => {
    resolvePlanComment.mockResolvedValue({ ok: true, message: "Comment resolved." });
    const { unmount } = render(<SectionComments {...base} comments={[comment({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark resolved" }));
    expect(resolvePlanComment).toHaveBeenCalledWith({ commentId: C1, resolved: true });
    unmount();
    render(<SectionComments {...base} viewerId="someone" comments={[comment({})]} />);
    expect(screen.queryByRole("button", { name: "Mark resolved" })).toBeNull();
    cleanup();
    render(<SectionComments {...base} viewerId="u1" isLead comments={[comment({})]} />);
    expect(screen.getByRole("button", { name: "Mark resolved" })).toBeTruthy();
  });

  it("a locked plan shows comments but no forms or buttons", () => {
    render(<SectionComments {...base} locked comments={comments} />);
    expect(screen.getByText("Say more about provision.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
