// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_WARNINGS, previewFormSetup } from "@/app/portal/preview/calendar/fixtures";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
const checkEvent = vi.fn();
const saveEvent = vi.fn();
vi.mock("@/lib/portal/calendar/actions", () => ({
  checkEvent: (...a: unknown[]) => checkEvent(...a),
  saveEvent: (...a: unknown[]) => saveEvent(...a),
}));

const { EventForm } = await import("./EventForm");

afterEach(cleanup);
beforeEach(() => {
  push.mockReset();
  checkEvent.mockReset();
  saveEvent.mockReset();
});

const WARN_ONLY = { ...PREVIEW_WARNINGS.check, blackout: null };

describe("EventForm", () => {
  it("ties the blackout refusal to the repeat field and keeps the plain submit label", () => {
    render(<EventForm setup={previewFormSetup(true)} preview={PREVIEW_WARNINGS} />);
    const until = screen.getByLabelText("Repeat until");
    expect(until.getAttribute("aria-invalid")).toBe("true");
    const describedBy = until.getAttribute("aria-describedby") ?? "";
    const error = document.getElementById(describedBy.split(" ").find((d) => d.endsWith("-error")) ?? "");
    expect(error?.textContent).toContain("Good Friday, March 26, 2027");
    expect(screen.getByText(/Clashes with/).textContent).toContain("Youth Night");
    expect(screen.getByRole("button", { name: "Submit for approval" })).toBeTruthy();
  });

  it("warns first, then saves on Submit anyway", async () => {
    checkEvent.mockResolvedValue(WARN_ONLY);
    saveEvent.mockResolvedValue({ ok: true, id: "11111111-1111-4111-8111-111111111111" });
    render(<EventForm setup={previewFormSetup(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await screen.findByRole("button", { name: "Submit anyway" });
    expect(saveEvent).not.toHaveBeenCalled();
    expect(screen.getByText(/Book support now/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Submit anyway" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/portal/calendar/11111111-1111-4111-8111-111111111111"));
    expect(checkEvent).toHaveBeenCalledTimes(1);
  });

  it("checks again when the fields change after a warning", async () => {
    checkEvent.mockResolvedValue(WARN_ONLY);
    render(<EventForm setup={previewFormSetup(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await screen.findByRole("button", { name: "Submit anyway" });
    fireEvent.change(screen.getByLabelText("Event name"), { target: { value: "Youth worship night (moved)" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit anyway" }));
    await waitFor(() => expect(checkEvent).toHaveBeenCalledTimes(2));
    expect(saveEvent).not.toHaveBeenCalled();
  });

  it("shows save field errors next to their fields", async () => {
    checkEvent.mockResolvedValue({ ...WARN_ONLY, groups: [], leadTime: false });
    saveEvent.mockResolvedValue({ ok: false, error: "Check the highlighted fields.", fieldErrors: { ministryId: "You can only propose events for ministries you belong to." } });
    render(<EventForm setup={previewFormSetup(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await screen.findByRole("alert");
    expect(screen.getByLabelText("Ministry").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("You can only propose events for ministries you belong to.")).toBeTruthy();
  });

  it("reads Saving… while the save runs, not Checking…", async () => {
    checkEvent.mockResolvedValue({ ...WARN_ONLY, groups: [], leadTime: false });
    saveEvent.mockReturnValue(new Promise(() => {}));
    render(<EventForm setup={previewFormSetup(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await screen.findByRole("button", { name: "Saving…" });
    expect(screen.queryByRole("button", { name: "Checking…" })).toBeNull();
  });

  it("reads Checking… while the checks run", async () => {
    checkEvent.mockReturnValue(new Promise(() => {}));
    render(<EventForm setup={previewFormSetup(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    await screen.findByRole("button", { name: "Checking…" });
  });

  it("shows styled errors on an empty submit, focuses the first invalid field and calls nothing", async () => {
    render(<EventForm setup={previewFormSetup(false)} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Check the highlighted fields.");
    const title = screen.getByLabelText("Event name");
    expect(title.getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(checkEvent).not.toHaveBeenCalled();
    expect(saveEvent).not.toHaveBeenCalled();
  });

  it("shows the same styled errors in the dev preview", async () => {
    render(<EventForm setup={previewFormSetup(false)} preview={{}} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Check the highlighted fields.");
  });
});
