// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanContent } from "@/lib/portal/plans/content";
import type { PlanDetail } from "@/lib/portal/plans/detail";

const savePlanDraft = vi.fn();
const submitPlan = vi.fn();
vi.mock("@/lib/portal/plans/actions", () => ({ savePlanDraft, submitPlan }));

const { PlanEditor } = await import("./PlanEditor");
const { draftKey } = await import("./useAutosave");
const { fullPlan } = await import("@/lib/portal/plans/fixtures/fullPlan");

const M = "22222222-2222-4222-8222-222222222222";

const plan = (over: Partial<PlanDetail> = {}): PlanDetail => ({
  ministryId: M,
  name: "Youth",
  writesPlan: true,
  round: "not_started",
  reviewState: "draft",
  revision: 2,
  draftSavedAt: "2026-12-20T15:00:00Z",
  content: {},
  latestSnapshot: null,
  comments: [],
  viewer: { id: "u1", canEdit: true, canSubmit: true, canEnter: false, canSubmitAsEntry: false, submitsPlan: true, needsSecondSignIn: false, canReview: false, canFinalize: false, canReopen: false, leadIds: ["u1"] },
  dates: { set: false, lines: [] },
  ...over,
} as PlanDetail);

const nav = () => screen.getByRole("navigation", { name: "Plan sections" });
const sectionButton = (title: string) => within(nav()).getByRole("button", { name: new RegExp(title.replace(/[&]/g, "\\&")) });

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  savePlanDraft.mockReset();
  submitPlan.mockReset();
});

describe("PlanEditor", () => {
  it("offers to restore a newer copy from this device, and restoring fills the form", () => {
    const copy: { revision: number; content: PlanContent; at: string } = {
      revision: 2,
      content: { leader: "Ada from this device" },
      at: "2026-12-21T15:00:00Z",
    };
    localStorage.setItem(draftKey(M), JSON.stringify(copy));
    render(<PlanEditor plan={plan({ content: { leader: "Ada" } })} />);
    expect(screen.getByText("Restore what you typed on this device?")).toBeTruthy();
    expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada");
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada from this device");
    expect(screen.queryByText("Restore what you typed on this device?")).toBeNull();
  });

  it("doesn’t offer a copy older than the server’s save, and Discard drops a newer one", () => {
    localStorage.setItem(draftKey(M), JSON.stringify({ revision: 2, content: { leader: "Old" }, at: "2026-12-19T15:00:00Z" }));
    const { unmount } = render(<PlanEditor plan={plan()} />);
    expect(screen.queryByText("Restore what you typed on this device?")).toBeNull();
    unmount();
    localStorage.setItem(draftKey(M), JSON.stringify({ revision: 2, content: { leader: "New" }, at: "2026-12-21T15:00:00Z" }));
    render(<PlanEditor plan={plan()} />);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByText("Restore what you typed on this device?")).toBeNull();
    expect(localStorage.getItem(draftKey(M))).toBeNull();
  });

  describe("a device copy typed against an older revision", () => {
    const staleCopy = { revision: 1, content: { leader: "Ada from this device" }, at: "2026-12-21T15:00:00Z" };
    const STALE = "Someone saved this plan after you.";

    it("warns that restoring replaces a newer save, with Keep the saved plan focused first", () => {
      localStorage.setItem(draftKey(M), JSON.stringify(staleCopy));
      render(<PlanEditor plan={plan({ revision: 2, content: { leader: "Ada" } })} />);
      expect(screen.getByText(STALE)).toBeTruthy();
      expect(screen.getByText("Your device has a copy of what you typed. Restoring it replaces their changes.")).toBeTruthy();
      expect(screen.queryByText("Restore what you typed on this device?")).toBeNull();
      const keep = screen.getByRole("button", { name: "Keep the saved plan" });
      expect(document.activeElement).toBe(keep);
      expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada");
    });

    it("Keep the saved plan clears the copy and saves nothing", async () => {
      vi.useFakeTimers();
      localStorage.setItem(draftKey(M), JSON.stringify(staleCopy));
      render(<PlanEditor plan={plan({ revision: 2, content: { leader: "Ada" } })} />);
      fireEvent.click(screen.getByRole("button", { name: "Keep the saved plan" }));
      await act(async () => {
        vi.advanceTimersByTime(5_000);
      });
      expect(localStorage.getItem(draftKey(M))).toBeNull();
      expect(savePlanDraft).not.toHaveBeenCalled();
      expect(screen.queryByText(STALE)).toBeNull();
      expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada");
    });

    it("Replace with my copy fills the form and saves it once at the current revision", async () => {
      vi.useFakeTimers();
      savePlanDraft.mockResolvedValue({ ok: true, revision: 3, savedAt: "2026-12-22T15:00:00Z" });
      localStorage.setItem(draftKey(M), JSON.stringify(staleCopy));
      render(<PlanEditor plan={plan({ revision: 2, content: { leader: "Ada" } })} />);
      fireEvent.click(screen.getByRole("button", { name: "Replace with my copy" }));
      expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada from this device");
      await act(async () => {
        vi.advanceTimersByTime(5_000);
      });
      expect(savePlanDraft).toHaveBeenCalledTimes(1);
      expect(savePlanDraft).toHaveBeenCalledWith({ ministryId: M, revision: 2, content: { leader: "Ada from this device" } });
    });
  });

  it("hides the budget lines when spending switches to No, without deleting them", () => {
    render(<PlanEditor plan={plan({ content: { spending: "Yes", budgetLines: [{ item: "Snacks", costCents: 500 }] } })} />);
    fireEvent.click(sectionButton("Budget & Stewardship"));
    expect((screen.getByLabelText("Item/initiative") as HTMLInputElement).value).toBe("Snacks");
    fireEvent.click(screen.getByLabelText("No"));
    expect(screen.queryByLabelText("Item/initiative")).toBeNull();
    fireEvent.click(screen.getByLabelText("Yes"));
    expect((screen.getByLabelText("Item/initiative") as HTMLInputElement).value).toBe("Snacks");
    expect(screen.getByTestId("budget-total").textContent).toContain("$5.00");
  });

  it("marks a complete section Done and counts the rest in words", () => {
    const content: PlanContent = { leader: "Ada", email: "ada@example.org", phone: "555", datePrepared: "2026-12-20" };
    render(<PlanEditor plan={plan({ content })} />);
    expect(sectionButton("Ministry Profile & Leadership").textContent).toContain("Done");
    expect(sectionButton("Ministry Purpose & 2027 Outcomes").textContent).toContain("7 to answer");
  });

  it("shows the Conflict line when a save is refused as stale", async () => {
    vi.useFakeTimers();
    savePlanDraft.mockResolvedValue({ ok: false, error: "x", conflict: true });
    render(<PlanEditor plan={plan()} />);
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Ada" } });
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(
      screen.getByText("Someone else changed this plan since you opened it. Your text is kept on this device. Reload to see their changes."),
    ).toBeTruthy();
    expect(localStorage.getItem(draftKey(M))).not.toBeNull();
  });

  it("saves pending changes before submitting, then submits at the revision the save returned", async () => {
    savePlanDraft.mockResolvedValue({ ok: true, revision: 3, savedAt: "2026-12-21T15:00:00Z" });
    submitPlan.mockResolvedValue({ ok: true, message: "Plan submitted." });
    render(<PlanEditor plan={plan({ content: fullPlan })} />);
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Grace E." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Initial plan" }));
    });
    expect(savePlanDraft).toHaveBeenCalledWith({ ministryId: M, revision: 2, content: { ...fullPlan, leader: "Grace E." } });
    expect(submitPlan).toHaveBeenCalledWith({ ministryId: M, revision: 3 });
    expect(savePlanDraft.mock.invocationCallOrder[0]).toBeLessThan(submitPlan.mock.invocationCallOrder[0]);
    expect(screen.getByText("Plan submitted.")).toBeTruthy();
  });

  it("doesn’t submit when the save before it fails", async () => {
    savePlanDraft.mockResolvedValue({ ok: false, error: "nope" });
    render(<PlanEditor plan={plan({ content: fullPlan })} />);
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Grace E." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Initial plan" }));
    });
    expect(submitPlan).not.toHaveBeenCalled();
    expect(screen.getByText("Not saved. Check your connection; your text is kept on this device.")).toBeTruthy();
  });

  it("treats a conflict on submit like a save conflict", async () => {
    submitPlan.mockResolvedValue({ ok: false, error: "x", conflict: true });
    render(<PlanEditor plan={plan({ content: fullPlan })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Initial plan" }));
    });
    expect(submitPlan).toHaveBeenCalledWith({ ministryId: M, revision: 2 });
    expect(
      screen.getByText("Someone else changed this plan since you opened it. Your text is kept on this device. Reload to see their changes."),
    ).toBeTruthy();
    expect((screen.getByRole("button", { name: "Submit Initial plan" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows members who aren’t leads the lead-only hint", () => {
    render(<PlanEditor plan={plan({ viewer: { id: "u9", canEdit: true, canSubmit: false, canEnter: false, canSubmitAsEntry: false, submitsPlan: false, needsSecondSignIn: false, canReview: false, canFinalize: false, canReopen: false, leadIds: ["u1"] } })} />);
    expect(screen.getByText("Your ministry lead submits the plan.")).toBeTruthy();
  });

  it("offers the View submitted plan tab once a snapshot exists, and not before", () => {
    const snapshot = { id: "s1", number: 1, round: "initial" as const, submittedAt: "2026-12-20T15:00:00Z", content: {}, enteredForMinistry: false, submittedByName: "Grace Ellis" };
    render(<PlanEditor plan={plan({ round: "initial", reviewState: "revising", latestSnapshot: snapshot })} />);
    const tabs = screen.getByRole("navigation", { name: "Plan views" });
    expect(within(tabs).getByRole("link", { name: "Edit draft" }).getAttribute("aria-current")).toBe("page");
    expect(within(tabs).getByRole("link", { name: "View submitted plan" }).getAttribute("href")).toBe(`/portal/plans/${M}?mode=submitted`);
    cleanup();
    render(<PlanEditor plan={plan()} />);
    expect(screen.queryByRole("navigation", { name: "Plan views" })).toBeNull();
  });

  describe("an admin entering the plan from its Word form", () => {
    const entering = {
      id: "a1",
      canEdit: false,
      canSubmit: false,
      canEnter: true,
      canSubmitAsEntry: true,
      submitsPlan: true,
      needsSecondSignIn: false,
      canReview: true,
      canFinalize: false,
      canReopen: false,
      leadIds: ["u1"],
    };
    const BANNER = "You’re entering this plan for Youth from their Word form.";

    it("shows the banner and an enabled submit button, not the lead-only hint", () => {
      render(<PlanEditor plan={plan({ content: fullPlan, viewer: entering })} entering />);
      expect(screen.getByText(BANNER)).toBeTruthy();
      expect((screen.getByRole("button", { name: "Submit Initial plan" }) as HTMLButtonElement).disabled).toBe(false);
      expect(screen.queryByText("Your ministry lead submits the plan.")).toBeNull();
    });

    it("keeps the button, disabled, while the plan is with reviewers", () => {
      render(
        <PlanEditor plan={plan({ content: fullPlan, round: "initial", reviewState: "with_reviewers", viewer: { ...entering, canSubmitAsEntry: false } })} entering />,
      );
      expect((screen.getByRole("button", { name: "Submit Revised plan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("shows no banner outside entry mode", () => {
      render(<PlanEditor plan={plan()} />);
      expect(screen.queryByText(BANNER)).toBeNull();
    });
  });

  it("gives an admin team member the button, disabled, while the plan is with reviewers", () => {
    const viewer = { id: "a2", canEdit: true, canSubmit: false, canEnter: false, canSubmitAsEntry: false, submitsPlan: true, needsSecondSignIn: false, canReview: false, canFinalize: false, canReopen: false, leadIds: ["u1"] };
    render(<PlanEditor plan={plan({ content: fullPlan, round: "initial", reviewState: "with_reviewers", viewer })} />);
    expect((screen.getByRole("button", { name: "Submit Revised plan" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Your ministry lead submits the plan.")).toBeNull();
  });
});
