// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const finalizePlan = vi.fn();
const reopenPlan = vi.fn();
vi.mock("@/lib/portal/plans/actions", () => ({ finalizePlan, reopenPlan }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { FinalPanel } = await import("./FinalPanel");

const M = "22222222-2222-4222-8222-222222222222";
const S = "33333333-3333-4333-8333-333333333333";
const CONFIRM = "The Board and the pastor have agreed this plan. Mark it Final? It will be locked.";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  finalizePlan.mockReset();
  reopenPlan.mockReset();
  refresh.mockReset();
});

describe("FinalPanel", () => {
  it("shows nothing to someone who can neither finalize nor reopen", () => {
    const { container } = render(<FinalPanel ministryId={M} snapshotId={S} canFinalize={false} canReopen={false} />);
    expect(container.innerHTML).toBe("");
  });

  it("Mark Final asks first, and calls finalizePlan with the latest snapshot only after the confirm", async () => {
    finalizePlan.mockResolvedValue({ ok: true, message: "Plan marked Final." });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<FinalPanel ministryId={M} snapshotId={S} canFinalize canReopen={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark Final" }));
    expect(confirm).toHaveBeenCalledWith(CONFIRM);
    expect(finalizePlan).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Mark Final" }));
    expect(finalizePlan).toHaveBeenCalledWith({ ministryId: M, snapshotId: S });
    expect(await screen.findByText("Plan marked Final.")).toBeTruthy();
  });

  it("is headed Pastor’s sign-off and says Final locks the plan, which can be reopened", () => {
    render(<FinalPanel ministryId={M} snapshotId={S} canFinalize canReopen={false} openComments={0} />);
    expect(screen.getByRole("heading", { name: "Pastor’s sign-off" })).toBeTruthy();
    expect(screen.getByText("Marking it Final locks the plan. You can reopen it later.")).toBeTruthy();
    expect(screen.queryByText(/still open/)).toBeNull();
  });

  it("says how many comments are still open", () => {
    const { rerender } = render(<FinalPanel ministryId={M} snapshotId={S} canFinalize canReopen={false} openComments={1} />);
    expect(screen.getByText("1 comment is still open.")).toBeTruthy();
    rerender(<FinalPanel ministryId={M} snapshotId={S} canFinalize canReopen={false} openComments={3} />);
    expect(screen.getByText("3 comments are still open.")).toBeTruthy();
  });

  it("keeps the same heading on a Final plan an approver can reopen", () => {
    render(<FinalPanel ministryId={M} snapshotId={S} canFinalize={false} canReopen openComments={0} />);
    expect(screen.getByRole("heading", { name: "Pastor’s sign-off" })).toBeTruthy();
    expect(screen.queryByText(/Marking it Final/)).toBeNull();
  });

  it("shows a refusal from Mark Final", async () => {
    finalizePlan.mockResolvedValue({ ok: false, error: "You can’t change this plan." });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<FinalPanel ministryId={M} snapshotId={S} canFinalize canReopen={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark Final" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You can’t change this plan.");
  });

  it("Reopen plan with an empty reason shows the error and doesn’t call the action", () => {
    render(<FinalPanel ministryId={M} snapshotId={S} canFinalize={false} canReopen />);
    fireEvent.click(screen.getByRole("button", { name: "Reopen plan" }));
    expect(screen.getByText("Say why it’s being reopened.")).toBeTruthy();
    expect(screen.getByLabelText("Why is it being reopened?").getAttribute("aria-invalid")).toBe("true");
    expect(reopenPlan).not.toHaveBeenCalled();
  });

  it("Reopen plan sends the reason", async () => {
    reopenPlan.mockResolvedValue({ ok: true, message: "Plan reopened." });
    render(<FinalPanel ministryId={M} snapshotId={S} canFinalize={false} canReopen />);
    fireEvent.change(screen.getByLabelText("Why is it being reopened?"), { target: { value: "The Board asked for a smaller budget." } });
    fireEvent.click(screen.getByRole("button", { name: "Reopen plan" }));
    expect(reopenPlan).toHaveBeenCalledWith({ ministryId: M, reason: "The Board asked for a smaller budget." });
    expect(await screen.findByText("Plan reopened.")).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });
});
