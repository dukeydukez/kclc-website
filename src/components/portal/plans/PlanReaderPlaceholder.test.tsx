// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PlanDetail, PlanSnapshotView, PlanViewer } from "@/lib/portal/plans/detail";
import { PlanReaderPlaceholder } from "./PlanReaderPlaceholder";

const M = "22222222-2222-4222-8222-222222222222";

const viewer: PlanViewer = {
  id: "a1",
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

const snapshot: PlanSnapshotView = {
  id: "s1",
  number: 1,
  round: "initial",
  submittedAt: "2026-12-20T15:00:00Z",
  content: {},
  enteredForMinistry: true,
  submittedByName: "Grace Admin",
};

const plan = (over: Partial<PlanDetail> = {}): PlanDetail => ({
  ministryId: M,
  name: "Youth",
  writesPlan: true,
  round: "initial",
  reviewState: "with_reviewers",
  revision: 2,
  draftSavedAt: null,
  content: {},
  latestSnapshot: null,
  comments: [],
  viewer,
  dates: { set: false, lines: [] },
  ...over,
});

afterEach(cleanup);

describe("PlanReaderPlaceholder", () => {
  it("says who entered the latest round from the Word form", () => {
    render(<PlanReaderPlaceholder plan={plan({ latestSnapshot: snapshot })} />);
    expect(screen.getByText("Entered by Grace Admin from the Word form")).toBeTruthy();
  });

  it("says nothing when the lead submitted it", () => {
    render(<PlanReaderPlaceholder plan={plan({ latestSnapshot: { ...snapshot, enteredForMinistry: false } })} />);
    expect(screen.queryByText(/from the Word form/)).toBeNull();
  });

  it("asks an admin at aal1 to finish two-step sign-in before entering, and links to it", () => {
    render(<PlanReaderPlaceholder plan={plan({ viewer: { ...viewer, needsSecondSignIn: true } })} />);
    expect(screen.getByText("Finish two-step sign-in to enter this plan from its Word form.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Verify my code" });
    expect(link.getAttribute("href")).toBe(`/portal/security/verify?next=${encodeURIComponent(`/portal/plans/${M}`)}`);
  });

  it("shows no prompt to anyone else", () => {
    render(<PlanReaderPlaceholder plan={plan()} />);
    expect(screen.queryByText(/two-step/)).toBeNull();
  });

  it("offers an admin who can enter the Enter from Word form link", () => {
    render(<PlanReaderPlaceholder plan={plan({ viewer: { ...viewer, canEnter: true, canSubmitAsEntry: true, submitsPlan: true } })} />);
    expect(screen.getByRole("link", { name: "Enter from Word form" }).getAttribute("href")).toBe(`/portal/plans/${M}?mode=enter`);
  });

  it("offers no Enter link to anyone who can't enter", () => {
    render(<PlanReaderPlaceholder plan={plan()} />);
    expect(screen.queryByRole("link", { name: "Enter from Word form" })).toBeNull();
  });
});
