// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/portal/auth/schema";

const saveMyDetails = vi.fn(async (_fd: FormData): Promise<ActionResult> => ({ ok: true, message: "Saved." }));
vi.mock("@/lib/portal/birthdays/actions", () => ({ saveMyDetails: (fd: FormData) => saveMyDetails(fd) }));

const { AboutYouForm } = await import("./AboutYouForm");

const BLANK = { preferredName: null, month: null, day: null, year: null, answered: false };
const COPY = "Staff see the month and day on the home page, calendar and directory. Only super admins see the year.";
const NOT_SHARE = "I\u2019d rather not share";

afterEach(() => {
  cleanup();
  saveMyDetails.mockClear();
});

const save = async (name = "Save") => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};
const optionValues = (label: string) =>
  [...(screen.getByLabelText(label) as HTMLSelectElement).options].map((o) => o.value).filter(Boolean);

describe("AboutYouForm", () => {
  it("leaves the name empty with the full name as placeholder on the gate and on an unset account", () => {
    render(<AboutYouForm mode="gate" fullName="Grace Adeyemi" initial={BLANK} />);
    const gate = screen.getByLabelText(/What should we call you\?/) as HTMLInputElement;
    expect(gate.value).toBe("");
    expect(gate.placeholder).toBe("Grace Adeyemi");
    // Italic and still text-subtext (7.3:1), so it never reads as typed text.
    expect(gate.className).toMatch(/placeholder:italic/);
    expect(gate.className).toMatch(/placeholder:text-subtext/);
    cleanup();
    render(<AboutYouForm mode="account" fullName="Grace Adeyemi" initial={{ ...BLANK, answered: true }} />);
    const account = screen.getByLabelText(/What should we call you\?/) as HTMLInputElement;
    expect(account.value).toBe("");
    expect(account.placeholder).toBe("Grace Adeyemi");
  });

  it("pre-fills My account with the saved preferred name", () => {
    render(<AboutYouForm mode="account" fullName="Grace Adeyemi" initial={{ ...BLANK, preferredName: "Gee", answered: true }} />);
    expect((screen.getByLabelText(/What should we call you\?/) as HTMLInputElement).value).toBe("Gee");
  });

  it("gives the name hint at 14px and the approved wording", () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    const hint = screen.getByText("Like Sis. Monique or Deacon Ray. Leave it blank to use your name.");
    expect(hint.className).toMatch(/\btext-sm\b/);
    expect(hint.className).not.toMatch(/\btext-xs\b/);
    expect(screen.getByText(COPY).className).toMatch(/\btext-sm\b/);
  });

  it("shows the approved copy verbatim", () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    expect(screen.getByText(COPY)).toBeTruthy();
  });

  it("offers two equal choices with neither picked", () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    expect((screen.getByRole("radio", { name: "Share my birthday" }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole("radio", { name: NOT_SHARE }) as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText("Month")).toBeNull();
  });

  it("offers February 29, and day options follow the month", () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    fireEvent.click(screen.getByRole("radio", { name: "Share my birthday" }));
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2" } });
    const feb = optionValues("Day");
    expect(feb).toContain("29");
    expect(feb).not.toContain("30");
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "4" } });
    expect(optionValues("Day")).toContain("30");
    expect(optionValues("Day")).not.toContain("31");
    expect((screen.getByLabelText(/^Year/) as HTMLInputElement).getAttribute("inputmode")).toBe("numeric");
  });

  it("clears a day the new month doesn't have", () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    fireEvent.click(screen.getByRole("radio", { name: "Share my birthday" }));
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "31" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2" } });
    expect((screen.getByLabelText("Day") as HTMLSelectElement).value).toBe("");
  });

  it("hides the date fields on I\u2019d rather not share", () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    fireEvent.click(screen.getByRole("radio", { name: "Share my birthday" }));
    expect(screen.getByLabelText("Month")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: NOT_SHARE }));
    expect(screen.queryByLabelText("Month")).toBeNull();
    expect(screen.queryByLabelText("Day")).toBeNull();
    expect(screen.queryByLabelText(/^Year/)).toBeNull();
  });

  it("blocks Save until a choice is made", async () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    await save();
    expect(saveMyDetails).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Choose whether to share your birthday.");
  });

  it("marks the fieldset invalid and points the choice rows at the error and the copy", async () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    const yes = screen.getByRole("radio", { name: "Share my birthday" });
    expect(screen.getByRole("group").getAttribute("aria-invalid")).toBeNull();
    expect(yes.getAttribute("aria-describedby")).toBe("about-birthday-copy");
    await save();
    for (const name of ["Share my birthday", NOT_SHARE]) {
      const radio = screen.getByRole("radio", { name });
      expect(radio.getAttribute("aria-describedby")).toBe("about-birthday-copy about-share-error");
      expect((radio.closest("label") as HTMLElement).className).toMatch(/\bborder-burgundy\b/);
    }
    expect(screen.getByRole("group").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("group").getAttribute("aria-describedby")).toBe("about-birthday-copy about-share-error");
    expect(document.getElementById("about-share-error")?.textContent).toContain("Choose whether");
    fireEvent.click(screen.getByRole("radio", { name: NOT_SHARE }));
    expect(screen.getByRole("group").getAttribute("aria-invalid")).toBeNull();
  });

  it("sends the answer and next once a choice is made", async () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} next="/portal/plans" />);
    fireEvent.click(screen.getByRole("radio", { name: NOT_SHARE }));
    await save();
    expect(saveMyDetails).toHaveBeenCalledTimes(1);
    const fd = saveMyDetails.mock.calls[0][0];
    expect(fd.get("share")).toBe("no");
    expect(fd.get("next")).toBe("/portal/plans");
    expect(fd.get("preferredName")).toBe("");
  });

  it("shows field errors from the server as alerts", async () => {
    saveMyDetails.mockResolvedValueOnce({
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: { month: "Choose a month.", day: "Choose a day." },
    });
    render(<AboutYouForm mode="account" fullName="Grace" initial={BLANK} />);
    fireEvent.click(screen.getByRole("radio", { name: "Share my birthday" }));
    await save("Save about you");
    const alerts = screen.getAllByRole("alert").map((a) => a.textContent);
    expect(alerts).toEqual(expect.arrayContaining(["Check the highlighted fields.", "Choose a month.", "Choose a day."]));
    // The choice survives the round trip.
    expect((screen.getByRole("radio", { name: "Share my birthday" }) as HTMLInputElement).checked).toBe(true);
  });

  it("starts from the saved answer on My account", () => {
    render(
      <AboutYouForm mode="account" fullName="Grace" initial={{ preferredName: null, month: 3, day: 4, year: 1980, answered: true }} />,
    );
    expect((screen.getByRole("radio", { name: "Share my birthday" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Month") as HTMLSelectElement).value).toBe("3");
    expect((screen.getByLabelText("Day") as HTMLSelectElement).value).toBe("4");
    expect((screen.getByLabelText(/^Year/) as HTMLInputElement).value).toBe("1980");
  });

  it("never sends next from My account", async () => {
    render(<AboutYouForm mode="account" fullName="Grace" initial={{ ...BLANK, answered: true }} />);
    fireEvent.click(screen.getByRole("radio", { name: NOT_SHARE }));
    await save("Save about you");
    expect(saveMyDetails.mock.calls[0][0].get("next")).toBeNull();
  });

  it("keeps the date typed when switching to rather not share and back", () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    fireEvent.click(screen.getByRole("radio", { name: "Share my birthday" }));
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText(/^Year/), { target: { value: "1980" } });
    fireEvent.click(screen.getByRole("radio", { name: NOT_SHARE }));
    fireEvent.click(screen.getByRole("radio", { name: "Share my birthday" }));
    expect((screen.getByLabelText("Month") as HTMLSelectElement).value).toBe("3");
    expect((screen.getByLabelText("Day") as HTMLSelectElement).value).toBe("4");
    expect((screen.getByLabelText(/^Year/) as HTMLInputElement).value).toBe("1980");
  });

  it("guard: posts no birthday when rather not share is picked after typing one", async () => {
    render(<AboutYouForm mode="gate" fullName="Grace" initial={BLANK} />);
    fireEvent.click(screen.getByRole("radio", { name: "Share my birthday" }));
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText(/^Year/), { target: { value: "1980" } });
    fireEvent.click(screen.getByRole("radio", { name: NOT_SHARE }));
    await save();
    const fd = saveMyDetails.mock.calls[0][0];
    expect(fd.get("share")).toBe("no");
    expect(fd.get("month")).toBeNull();
    expect(fd.get("day")).toBeNull();
    expect(fd.get("year")).toBeNull();
  });
});
