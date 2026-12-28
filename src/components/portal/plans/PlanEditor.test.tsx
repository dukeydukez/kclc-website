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
const { ViewAsProvider } = await import("../view-as/ViewAsContext");
const { CELINE_BANNER } = await import("../view-as/fixtures");

const M = "22222222-2222-4222-8222-222222222222";
const RESTORE = "Restore what you typed on this device?";
const LOCKED = "This plan is Final. Ask the pastor if it needs to change.";
const TOO_LARGE = "This plan is too long to save. Shorten the longest answers and try again.";
const GENERIC = "Something went wrong. Please try again.";
const NOT_SAVED = "Not saved. Check your connection; your text is kept on this device.";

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
    localStorage.setItem(draftKey("u1", M), JSON.stringify(copy));
    render(<PlanEditor plan={plan({ content: { leader: "Ada" } })} />);
    expect(screen.getByText("Restore what you typed on this device?")).toBeTruthy();
    expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada");
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada from this device");
    expect(screen.queryByText("Restore what you typed on this device?")).toBeNull();
  });

  it("offers a same-revision copy whose answers differ, even when this device’s clock puts it before the server’s save", () => {
    localStorage.setItem(draftKey("u1", M), JSON.stringify({ revision: 2, content: { leader: "Ada typed" }, at: "2026-12-19T15:00:00Z" }));
    render(<PlanEditor plan={plan({ content: { leader: "Ada" } })} />);
    expect(screen.getByText(RESTORE)).toBeTruthy();
  });

  it("doesn’t offer a copy that matches the saved draft, and clears it", () => {
    localStorage.setItem(
      draftKey("u1", M),
      JSON.stringify({ revision: 2, content: { email: "ada@example.org", leader: "Ada" }, at: "2026-12-21T15:00:00Z" }),
    );
    render(<PlanEditor plan={plan({ content: { leader: "Ada", email: "ada@example.org" } })} />);
    expect(screen.queryByText(RESTORE)).toBeNull();
    expect(localStorage.getItem(draftKey("u1", M))).toBeNull();
  });

  it("Discard drops the copy", () => {
    localStorage.setItem(draftKey("u1", M), JSON.stringify({ revision: 2, content: { leader: "New" }, at: "2026-12-21T15:00:00Z" }));
    render(<PlanEditor plan={plan()} />);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByText(RESTORE)).toBeNull();
    expect(localStorage.getItem(draftKey("u1", M))).toBeNull();
  });

  it("puts away the offer on the first edit, so Restore can’t replace newer typing", () => {
    localStorage.setItem(draftKey("u1", M), JSON.stringify({ revision: 2, content: { leader: "Ada from this device" }, at: "2026-12-21T15:00:00Z" }));
    render(<PlanEditor plan={plan({ content: { leader: "Ada" } })} />);
    expect(screen.getByText(RESTORE)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Ada Mensah" } });
    expect(screen.queryByText(RESTORE)).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada Mensah");
  });

  it("ignores another person’s copy on this device", () => {
    localStorage.setItem(draftKey("u2", M), JSON.stringify({ revision: 2, content: { leader: "Someone else" }, at: "2026-12-21T15:00:00Z" }));
    render(<PlanEditor plan={plan({ content: { leader: "Ada" } })} />);
    expect(screen.queryByText(RESTORE)).toBeNull();
    expect(screen.queryByText("Someone saved this plan after you.")).toBeNull();
  });

  it("clears an old copy kept under the ministry alone, without offering it", () => {
    localStorage.setItem(`kclc-plan-draft:${M}`, JSON.stringify({ revision: 2, content: { leader: "Old style" }, at: "2026-12-21T15:00:00Z" }));
    render(<PlanEditor plan={plan({ content: { leader: "Ada" } })} />);
    expect(screen.queryByText(RESTORE)).toBeNull();
    expect(localStorage.getItem(`kclc-plan-draft:${M}`)).toBeNull();
  });

  describe("a device copy typed against an older revision", () => {
    const staleCopy = { revision: 1, content: { leader: "Ada from this device" }, at: "2026-12-21T15:00:00Z" };
    const STALE = "Someone saved this plan after you.";

    it("warns that restoring replaces a newer save, with Keep the saved plan focused first", () => {
      localStorage.setItem(draftKey("u1", M), JSON.stringify(staleCopy));
      render(<PlanEditor plan={plan({ revision: 2, content: { leader: "Ada" } })} />);
      expect(screen.getByText(STALE)).toBeTruthy();
      expect(screen.getByText("Your device has a copy of what you typed. Restoring it replaces their changes.")).toBeTruthy();
      expect(screen.queryByText("Restore what you typed on this device?")).toBeNull();
      const keep = screen.getByRole("button", { name: "Keep the saved plan" });
      expect(document.activeElement).toBe(keep);
      expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada");
    });

    it("puts the warning away on the first edit", () => {
      localStorage.setItem(draftKey("u1", M), JSON.stringify(staleCopy));
      render(<PlanEditor plan={plan({ revision: 2, content: { leader: "Ada" } })} />);
      fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Ada Mensah" } });
      expect(screen.queryByText(STALE)).toBeNull();
      expect(screen.queryByRole("button", { name: "Replace with my copy" })).toBeNull();
    });

    it("Keep the saved plan clears the copy and saves nothing", async () => {
      vi.useFakeTimers();
      localStorage.setItem(draftKey("u1", M), JSON.stringify(staleCopy));
      render(<PlanEditor plan={plan({ revision: 2, content: { leader: "Ada" } })} />);
      fireEvent.click(screen.getByRole("button", { name: "Keep the saved plan" }));
      await act(async () => {
        vi.advanceTimersByTime(5_000);
      });
      expect(localStorage.getItem(draftKey("u1", M))).toBeNull();
      expect(savePlanDraft).not.toHaveBeenCalled();
      expect(screen.queryByText(STALE)).toBeNull();
      expect((screen.getByLabelText("Ministry leader") as HTMLInputElement).value).toBe("Ada");
    });

    it("Replace with my copy fills the form and saves it once at the current revision", async () => {
      vi.useFakeTimers();
      savePlanDraft.mockResolvedValue({ ok: true, revision: 3, savedAt: "2026-12-22T15:00:00Z" });
      localStorage.setItem(draftKey("u1", M), JSON.stringify(staleCopy));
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

  it("reads Optional, not Done, for a section with nothing required until something is typed in it", () => {
    render(<PlanEditor plan={plan()} />);
    expect(sectionButton("Budget & Stewardship").textContent).toContain("Optional");
    expect(sectionButton("Major Events & Initiatives").textContent).toContain("Optional");
    expect(within(nav()).queryByText("Done")).toBeNull();
    cleanup();
    render(<PlanEditor plan={plan({ content: { spending: "No" } })} />);
    expect(sectionButton("Budget & Stewardship").textContent).toContain("Done");
    expect(sectionButton("Major Events & Initiatives").textContent).toContain("Optional");
  });

  it("shows one plain-words status pill in the header", () => {
    render(<PlanEditor plan={plan({ round: "initial", reviewState: "revising" })} />);
    expect(screen.getByText("Revising initial plan")).toBeTruthy();
    expect(screen.queryByText("Initial")).toBeNull();
  });

  it("offers Reload inside the conflict notice, which reloads the page and keeps the device copy", async () => {
    vi.useFakeTimers();
    savePlanDraft.mockResolvedValue({ ok: false, error: "x", conflict: true });
    const reload = vi.fn();
    render(<PlanEditor plan={plan()} reload={reload} />);
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Ada" } });
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(draftKey("u1", M)) ?? "{}").content).toEqual({ leader: "Ada" });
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
    expect(localStorage.getItem(draftKey("u1", M))).not.toBeNull();
  });

  describe("a save the server refuses", () => {
    const typeAndWait = async (value = "Ada") => {
      fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value } });
      await act(async () => {
        vi.advanceTimersByTime(1_500);
      });
    };

    it("shows the Locked text for a Final plan, not the connection line, and stops saving", async () => {
      vi.useFakeTimers();
      savePlanDraft.mockResolvedValue({ ok: false, error: LOCKED, stop: true });
      render(<PlanEditor plan={plan()} />);
      await typeAndWait();
      expect(screen.getByText(LOCKED)).toBeTruthy();
      expect(screen.queryByText(NOT_SAVED)).toBeNull();
      await typeAndWait("Ada M");
      await act(async () => {
        vi.advanceTimersByTime(5_000);
      });
      expect(savePlanDraft).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(draftKey("u1", M))).not.toBeNull();
    });

    it("shows the too-long text for a draft over the size limit", async () => {
      vi.useFakeTimers();
      savePlanDraft.mockResolvedValue({ ok: false, error: TOO_LARGE });
      render(<PlanEditor plan={plan()} />);
      await typeAndWait();
      expect(screen.getByText(TOO_LARGE)).toBeTruthy();
      expect(screen.queryByText(NOT_SAVED)).toBeNull();
    });

    it("keeps the connection line for a save that never reached the server", async () => {
      vi.useFakeTimers();
      savePlanDraft.mockRejectedValue(new Error("Failed to fetch"));
      render(<PlanEditor plan={plan()} />);
      await typeAndWait();
      expect(screen.getByText(NOT_SAVED)).toBeTruthy();
    });

    it("shows the refusal copy when the save before a submit is refused", async () => {
      savePlanDraft.mockResolvedValue({ ok: false, error: LOCKED, stop: true });
      render(<PlanEditor plan={plan({ content: fullPlan })} />);
      fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Grace E." } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Submit initial plan" }));
      });
      expect(submitPlan).not.toHaveBeenCalled();
      expect(screen.getByText(LOCKED)).toBeTruthy();
    });
  });

  it("lets a lead submit again once an edit after their submit has saved", async () => {
    const lead = { id: "u1", canEdit: true, canSubmit: true, canEnter: false, canSubmitAsEntry: false, submitsPlan: true, needsSecondSignIn: false, canReview: false, canFinalize: false, canReopen: false, leadIds: ["u1"] };
    savePlanDraft.mockResolvedValue({ ok: true, revision: 3, savedAt: "2026-12-21T15:00:00Z" });
    submitPlan.mockResolvedValue({ ok: true, message: "Plan submitted." });
    const first = plan({ content: fullPlan, round: "initial", reviewState: "revising", viewer: lead });
    const { rerender } = render(<PlanEditor plan={first} />);
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Grace E." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit revised plan" }));
    });
    // The page revalidates after the submit: the plan is with reviewers.
    rerender(<PlanEditor plan={{ ...first, revision: 3, reviewState: "with_reviewers", viewer: { ...lead, canSubmit: false } }} />);
    const button = () => screen.getByRole("button", { name: "Submit revised plan" }) as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    expect(screen.getByText("Initial plan with reviewers")).toBeTruthy();
    vi.useFakeTimers();
    savePlanDraft.mockResolvedValue({ ok: true, revision: 4, savedAt: "2026-12-21T16:00:00Z" });
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Grace Ellis" } });
    expect(button().disabled).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(button().disabled).toBe(false);
    expect(screen.getByText("Revising initial plan")).toBeTruthy();
  });

  it("saves pending changes before submitting, then submits at the revision the save returned", async () => {
    savePlanDraft.mockResolvedValue({ ok: true, revision: 3, savedAt: "2026-12-21T15:00:00Z" });
    submitPlan.mockResolvedValue({ ok: true, message: "Plan submitted." });
    render(<PlanEditor plan={plan({ content: fullPlan })} />);
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Grace E." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit initial plan" }));
    });
    expect(savePlanDraft).toHaveBeenCalledWith({ ministryId: M, revision: 2, content: { ...fullPlan, leader: "Grace E." } });
    expect(submitPlan).toHaveBeenCalledWith({ ministryId: M, revision: 3 });
    expect(savePlanDraft.mock.invocationCallOrder[0]).toBeLessThan(submitPlan.mock.invocationCallOrder[0]);
    expect(screen.getByText("Plan submitted.")).toBeTruthy();
  });

  it("doesn’t submit when the save before it fails", async () => {
    savePlanDraft.mockResolvedValue({ ok: false, error: GENERIC });
    render(<PlanEditor plan={plan({ content: fullPlan })} />);
    fireEvent.change(screen.getByLabelText("Ministry leader"), { target: { value: "Grace E." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit initial plan" }));
    });
    expect(submitPlan).not.toHaveBeenCalled();
    expect(screen.getByText("Not saved. Check your connection; your text is kept on this device.")).toBeTruthy();
  });

  it("treats a conflict on submit like a save conflict", async () => {
    submitPlan.mockResolvedValue({ ok: false, error: "x", conflict: true });
    render(<PlanEditor plan={plan({ content: fullPlan })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit initial plan" }));
    });
    expect(submitPlan).toHaveBeenCalledWith({ ministryId: M, revision: 2 });
    expect(
      screen.getByText("Someone else changed this plan since you opened it. Your text is kept on this device. Reload to see their changes."),
    ).toBeTruthy();
    expect((screen.getByRole("button", { name: "Submit initial plan" }) as HTMLButtonElement).disabled).toBe(true);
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
      expect((screen.getByRole("button", { name: "Submit initial plan" }) as HTMLButtonElement).disabled).toBe(false);
      expect(screen.queryByText("Your ministry lead submits the plan.")).toBeNull();
    });

    it("keeps the button, disabled, while the plan is with reviewers", () => {
      render(
        <PlanEditor plan={plan({ content: fullPlan, round: "initial", reviewState: "with_reviewers", viewer: { ...entering, canSubmitAsEntry: false } })} entering />,
      );
      expect((screen.getByRole("button", { name: "Submit revised plan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("shows no banner outside entry mode", () => {
      render(<PlanEditor plan={plan()} />);
      expect(screen.queryByText(BANNER)).toBeNull();
    });
  });

  it("gives an admin team member the button, disabled, while the plan is with reviewers", () => {
    const viewer = { id: "a2", canEdit: true, canSubmit: false, canEnter: false, canSubmitAsEntry: false, submitsPlan: true, needsSecondSignIn: false, canReview: false, canFinalize: false, canReopen: false, leadIds: ["u1"] };
    render(<PlanEditor plan={plan({ content: fullPlan, round: "initial", reviewState: "with_reviewers", viewer })} />);
    expect((screen.getByRole("button", { name: "Submit revised plan" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Your ministry lead submits the plan.")).toBeNull();
  });

  it("shows a saved, unsubmitted draft with the gold Draft in progress pill", () => {
    render(<PlanEditor plan={plan()} />);
    expect(screen.getByText("Draft in progress").className).toMatch(/bg-gold/);
  });

  describe("while viewing as someone", () => {
    it("offers no edits: every field and list button in the section is disabled", () => {
      render(
        <ViewAsProvider value={CELINE_BANNER}>
          <PlanEditor plan={plan({ content: { spending: "Yes", budgetLines: [{ item: "Snacks", costCents: 500 }] } })} />
        </ViewAsProvider>,
      );
      fireEvent.click(sectionButton("Budget & Stewardship"));
      const item = screen.getByLabelText("Item/initiative") as HTMLInputElement;
      expect(item.matches(":disabled")).toBe(true);
      expect(screen.getByLabelText("Yes").matches(":disabled")).toBe(true);
      const form = item.closest("fieldset");
      expect(form).not.toBeNull();
      const controls = Array.from(form!.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select, button"));
      expect(controls.length).toBeGreaterThan(2);
      for (const control of controls) expect(control.matches(":disabled")).toBe(true);
    });

    it("guard: not viewing, the same fields stay editable", () => {
      render(<PlanEditor plan={plan({ content: { spending: "Yes", budgetLines: [{ item: "Snacks", costCents: 500 }] } })} />);
      fireEvent.click(sectionButton("Budget & Stewardship"));
      expect((screen.getByLabelText("Item/initiative") as HTMLInputElement).matches(":disabled")).toBe(false);
    });
  });
});
