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
  it("the leadership preview offers Public, already chosen, with its website summary", () => {
    render(<EventForm setup={previewFormSetup(true, "leadership")} />);
    const publicChoice = screen.getByLabelText("Public (on kclcministries.org once confirmed)") as HTMLInputElement;
    expect(publicChoice.checked).toBe(true);
    expect((screen.getByRole("textbox", { name: /summary/i }) as HTMLTextAreaElement).value.length).toBeGreaterThan(0);
  });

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

  describe("the Public option", () => {
    const PUBLIC_LABEL = "Public (on kclcministries.org once confirmed)";
    const SUMMARY_LABEL = /^Summary for the website/;
    const leadershipSetup = () => ({ ...previewFormSetup(true), allowLeadershipVisibility: true, allowChurchWide: true, allowPublic: true });

    it("is offered to leadership, with the summary field shown once it's chosen", async () => {
      checkEvent.mockResolvedValue({ ...WARN_ONLY, groups: [], leadTime: false });
      saveEvent.mockReturnValue(new Promise(() => {}));
      render(<EventForm setup={leadershipSetup()} />);
      expect(screen.queryByLabelText(SUMMARY_LABEL)).toBeNull();
      const publicChoice = screen.getByLabelText(PUBLIC_LABEL);
      // 44 px tap target: the label around the radio carries min-h-11.
      expect(publicChoice.closest("label")?.className).toContain("min-h-11");
      fireEvent.click(publicChoice);
      const summary = screen.getByLabelText(SUMMARY_LABEL);
      expect(summary.hasAttribute("readonly")).toBe(false);
      fireEvent.change(summary, { target: { value: "Worship, games and a short talk." } });
      fireEvent.click(screen.getByRole("button", { name: "Add to calendar" }));
      await waitFor(() => expect(saveEvent).toHaveBeenCalled());
      expect(saveEvent.mock.calls[0][0]).toMatchObject({ visibility: "public", publicSummary: "Worship, games and a short talk." });
    });

    it("isn't offered below leadership on a new or non-public event", () => {
      render(<EventForm setup={previewFormSetup(true)} />);
      expect(screen.queryByLabelText(PUBLIC_LABEL)).toBeNull();
      expect(screen.queryByLabelText(SUMMARY_LABEL)).toBeNull();
    });

    it("stays visible, with a read-only summary, when a lead edits a public event", async () => {
      checkEvent.mockResolvedValue({ ...WARN_ONLY, groups: [], leadTime: false });
      saveEvent.mockReturnValue(new Promise(() => {}));
      const base = previewFormSetup(true);
      const setup = {
        ...base,
        eventId: "11111111-1111-4111-8111-111111111111",
        currentVisibility: "public" as const,
        resetsApproval: true,
        initial: { ...base.initial, visibility: "public", publicSummary: "Worship and games." },
      };
      render(<EventForm setup={setup} />);
      const publicChoice = screen.getByLabelText(PUBLIC_LABEL) as HTMLInputElement;
      expect(publicChoice.checked).toBe(true);
      const summary = screen.getByLabelText(SUMMARY_LABEL) as HTMLTextAreaElement;
      expect(summary.readOnly).toBe(true);
      expect(summary.value).toBe("Worship and games.");
      expect(screen.getByText(/name, date, time or place/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      await waitFor(() => expect(saveEvent).toHaveBeenCalled());
      expect(saveEvent.mock.calls[0][0]).toMatchObject({ visibility: "public", publicSummary: "Worship and games." });
    });
  });
});
