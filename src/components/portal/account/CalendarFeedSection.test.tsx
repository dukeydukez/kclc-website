// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const setFeedBirthdays = vi.fn();
vi.mock("@/lib/portal/account/actions", () => ({
  rotateCalendarFeedToken: vi.fn(),
  setFeedMinistries: vi.fn(),
  setFeedBirthdays: (on: boolean) => setFeedBirthdays(on),
}));

const { CalendarFeedSection } = await import("./CalendarFeedSection");

afterEach(() => {
  cleanup();
  setFeedBirthdays.mockReset();
});

const LINE = "Adds staff birthdays (month and day only) to your phone calendar.";

describe("CalendarFeedSection: Include birthdays", () => {
  it("shows the switch off by default, with its line", () => {
    render(<CalendarFeedSection hasFeed ministries={[]} selected={[]} />);
    const sw = screen.getByRole("switch", { name: "Include birthdays" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(sw.className).toMatch(/\bmin-h-11\b/);
    expect(sw.className).not.toMatch(/transition-all/);
  });

  it("is disabled until a feed exists", () => {
    render(<CalendarFeedSection hasFeed={false} ministries={[]} selected={[]} />);
    expect((screen.getByRole("switch", { name: "Include birthdays" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("reflects a saved choice", () => {
    render(<CalendarFeedSection hasFeed includeBirthdays ministries={[]} selected={[]} />);
    expect(screen.getByRole("switch", { name: "Include birthdays" }).getAttribute("aria-checked")).toBe("true");
  });

  it("saves the new value and rolls back on failure", async () => {
    setFeedBirthdays.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "Something went wrong. Please try again." });
    render(<CalendarFeedSection hasFeed ministries={[]} selected={[]} />);
    const sw = screen.getByRole("switch", { name: "Include birthdays" });
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(setFeedBirthdays).toHaveBeenLastCalledWith(true);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(setFeedBirthdays).toHaveBeenLastCalledWith(false);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
  });
});
