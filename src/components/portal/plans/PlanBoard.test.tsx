// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanBoard as Board, PlanRow } from "@/lib/portal/plans/legacy-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
const updatePlan = vi.fn();
vi.mock("@/lib/portal/plans/actions", () => ({ updatePlan: (...args: unknown[]) => updatePlan(...args) }));
vi.mock("@/lib/portal/files/actions", () => ({ downloadUrl: vi.fn() }));

const { PlanBoard } = await import("./PlanBoard");

const MINISTRY = "22222222-2222-4222-8222-222222222222";
const FILE = "55555555-5555-4555-8555-555555555555";

const row = (over: Partial<PlanRow> = {}): PlanRow => ({
  ministryId: MINISTRY,
  ministryName: "Youth",
  status: "initial",
  updatedAt: "2026-12-14T15:00:00Z",
  updatedByName: "Ada Mensah",
  file: { id: FILE, name: "Youth plan.pdf" },
  editable: true,
  hasFolder: true,
  fileChoices: [{ id: FILE, name: "Youth plan.pdf" }],
  ...over,
});

const board = (over: Partial<Board> = {}): Board => ({ rows: [row()], canSeeAll: false, formUrl: null, ...over });

afterEach(() => {
  cleanup();
  updatePlan.mockReset();
});

describe("PlanBoard", () => {
  it("sets the intro and the no-folder note at the 56ch intro measure", () => {
    render(<PlanBoard board={board({ rows: [row({ hasFolder: false })] })} />);
    expect(screen.getByText(/Set the status as your ministry/).className).toMatch(/max-w-\[56ch\]/);
    const notes = document.querySelectorAll("p.text-burgundy");
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) expect(n.className).toMatch(/max-w-\[56ch\]/);
  });

  it("PlanBoard hides the form button when formUrl is null and shows \"No changes yet\" for a null updatedAt", () => {
    render(<PlanBoard board={board({ rows: [row({ updatedAt: null, updatedByName: null, status: "not_started" })] })} />);
    expect(screen.queryByRole("link", { name: /planning form/i })).toBeNull();
    expect(screen.getByText("No changes yet")).toBeTruthy();
  });

  it("opens the planning form in a new tab when the URL is set", () => {
    render(<PlanBoard board={board({ formUrl: "https://forms.example/plan" })} />);
    const link = screen.getByRole("link", { name: /Open the 2027 planning form/ });
    expect(link.getAttribute("href")).toBe("https://forms.example/plan");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("reads the last change as Month Day, Year with who made it", () => {
    render(<PlanBoard board={board()} />);
    expect(screen.getByText(/December 14, 2026/)).toBeTruthy();
    expect(screen.getByText(/Ada Mensah/)).toBeTruthy();
  });

  it("spells every status out in words", () => {
    render(<PlanBoard board={board({ canSeeAll: true, rows: [row({ status: "final" })] })} />);
    const summary = screen.getByRole("list", { name: "Plans by status" });
    for (const label of ["Not started", "Initial", "Revised", "Final"]) expect(within(summary).getByText(label)).toBeTruthy();
    expect(within(summary).getAllByText("0")).toHaveLength(3);
  });

  it("shows the counts to leadership only", () => {
    render(<PlanBoard board={board()} />);
    expect(screen.queryByRole("list", { name: "Plans by status" })).toBeNull();
  });

  it("tells a lead to ask an admin when the ministry has no folder", () => {
    render(<PlanBoard board={board({ rows: [row({ hasFolder: false, fileChoices: [], file: null })] })} />);
    expect(screen.getByText("Ask an admin to add a folder for this ministry.")).toBeTruthy();
    expect(screen.queryByLabelText("Plan file")).toBeNull();
  });

  it("offers a status select and a file picker limited to the ministry's files", () => {
    render(<PlanBoard board={board()} />);
    const status = screen.getByLabelText("Status") as HTMLSelectElement;
    expect([...status.options].map((o) => o.text)).toEqual(["Not started", "Initial", "Revised", "Final"]);
    const file = screen.getByLabelText("Plan file") as HTMLSelectElement;
    expect([...file.options].map((o) => o.text)).toEqual(["No file", "Youth plan.pdf"]);
  });

  it("leaves read-only rows without the editor", () => {
    render(<PlanBoard board={board({ rows: [row({ editable: false })] })} />);
    expect(screen.queryByLabelText("Status")).toBeNull();
  });

  it("saves through updatePlan and shows a refusal", async () => {
    updatePlan.mockResolvedValueOnce({ ok: false, error: "Only this ministry’s lead or leadership can update this plan." });
    render(<PlanBoard board={board()} />);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "final" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Youth plan" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("lead or leadership"));
    expect(updatePlan).toHaveBeenCalledWith({ ministryId: MINISTRY, status: "final", fileId: FILE, updatedAt: "2026-12-14T15:00:00Z" });
  });

  it("after a refresh, a stale edit sends the token it loaded with, so the save is refused instead of undoing the newer change", async () => {
    const OTHER = "66666666-6666-4666-8666-666666666666";
    const choices = [{ id: FILE, name: "Youth plan.pdf" }, { id: OTHER, name: "Youth plan v2.pdf" }];
    updatePlan.mockResolvedValueOnce({ ok: false, error: "Someone else just changed this plan. Refresh to see it." });
    const { rerender } = render(<PlanBoard board={board({ rows: [row({ fileChoices: choices })] })} />);
    // Someone else moves the status on; the board refreshes (another row saved).
    rerender(<PlanBoard board={board({ rows: [row({ fileChoices: choices, status: "final", updatedAt: "2026-12-14T16:00:00Z" })] })} />);
    fireEvent.change(screen.getByLabelText("Plan file"), { target: { value: OTHER } });
    fireEvent.click(screen.getByRole("button", { name: "Save Youth plan" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Someone else just changed this plan"));
    expect(updatePlan).toHaveBeenCalledWith({ ministryId: MINISTRY, status: "initial", fileId: OTHER, updatedAt: "2026-12-14T15:00:00Z" });
  });

  it("after its own save, the editor takes the refreshed row, so a second save isn't refused", async () => {
    updatePlan.mockResolvedValue({ ok: true, message: "Plan saved." });
    const { rerender } = render(<PlanBoard board={board()} />);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "revised" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Youth plan" }));
    await waitFor(() => expect(screen.getByText("Plan saved.")).toBeTruthy());
    // The message shows before the save's transition has finished: the editor's
    // own-save flag is set just after it. Rerendering in that gap let the late
    // flag resync the editor over the next edit, so wait for the transition to end.
    await waitFor(() => expect((screen.getByRole("button", { name: "Save Youth plan" }) as HTMLButtonElement).disabled).toBe(false));
    rerender(<PlanBoard board={board({ rows: [row({ status: "revised", updatedAt: "2026-12-14T16:00:00Z" })] })} />);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "final" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Youth plan" }));
    await waitFor(() => expect(updatePlan).toHaveBeenCalledTimes(2));
    expect(updatePlan).toHaveBeenLastCalledWith({ ministryId: MINISTRY, status: "final", fileId: FILE, updatedAt: "2026-12-14T16:00:00Z" });
  });

  it("an editable card shows its file once: an Open link beside the picker, no static Plan file line", () => {
    render(<PlanBoard board={board()} />);
    expect(screen.queryByText("Plan file:")).toBeNull();
    const open = screen.getByRole("button", { name: "Open Youth plan.pdf" });
    expect(open.textContent).toBe("Open");
    const picker = screen.getByLabelText("Plan file");
    expect(open.closest("div")?.contains(picker)).toBe(true);
  });

  it("a read-only card keeps the static Plan file line", () => {
    render(<PlanBoard board={board({ rows: [row({ editable: false })] })} />);
    expect(screen.getByText("Plan file:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download Youth plan.pdf" })).toBeTruthy();
  });

  it("with no folder, Save sits right after Status instead of across an empty column", () => {
    render(<PlanBoard board={board({ rows: [row({ hasFolder: false, fileChoices: [], file: null })] })} />);
    const grid = screen.getByLabelText("Status").closest("form")?.firstElementChild as HTMLElement;
    expect(grid.children).toHaveLength(2);
    expect(grid.className).toMatch(/sm:justify-start/);
  });
});
