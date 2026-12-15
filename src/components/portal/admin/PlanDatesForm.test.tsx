// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const setPlanDates = vi.fn(async (_input: unknown) => ({ ok: true as const, message: "Plan dates saved." }));
vi.mock("@/lib/portal/plans/actions", () => ({ setPlanDates: (input: unknown) => setPlanDates(input) }));

const { PlanDatesForm } = await import("./PlanDatesForm");

const SET = { initialDue: "2027-01-11", revisedDue: "2027-02-01", boardSignoff: "2027-03-07" };
const shown = () => within(screen.getByRole("list", { name: "Plan pages show" })).getAllByRole("listitem").map((li) => li.textContent);

beforeEach(() => setPlanDates.mockClear());
afterEach(cleanup);

describe("PlanDatesForm", () => {
  it("shows the three dates and the lines plan pages will show", () => {
    render(<PlanDatesForm initial={SET} />);
    expect((screen.getByLabelText("Initial plans due") as HTMLInputElement).value).toBe("2027-01-11");
    expect((screen.getByLabelText("Revised plans due") as HTMLInputElement).value).toBe("2027-02-01");
    expect((screen.getByLabelText("Board sign-off") as HTMLInputElement).value).toBe("2027-03-07");
    expect(shown()).toEqual(["Initial plans due January 11, 2027", "Revised plans due February 1, 2027", "Board sign-off March 7, 2027"]);
  });

  it("saves all three dates through setPlanDates", async () => {
    render(<PlanDatesForm initial={{ initialDue: "2027-01-11", revisedDue: null, boardSignoff: null }} />);
    fireEvent.change(screen.getByLabelText("Revised plans due"), { target: { value: "2027-02-08" } });
    fireEvent.change(screen.getByLabelText("Board sign-off"), { target: { value: "2027-03-14" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save plan dates" }));
    });
    expect(setPlanDates).toHaveBeenCalledWith({ initialDue: "2027-01-11", revisedDue: "2027-02-08", boardSignoff: "2027-03-14" });
    expect(screen.getByText("Plan dates saved.")).toBeTruthy();
  });

  it("saves cleared dates as null and shows Dates to come from Operations", async () => {
    render(<PlanDatesForm initial={SET} />);
    for (const label of ["Initial plans due", "Revised plans due", "Board sign-off"]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: "" } });
    }
    expect(shown()).toEqual(["Dates to come from Operations"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save plan dates" }));
    });
    expect(setPlanDates).toHaveBeenCalledWith({ initialDue: null, revisedDue: null, boardSignoff: null });
  });

  it("shows a refusal from the server", async () => {
    setPlanDates.mockResolvedValueOnce({ ok: false, error: "Something went wrong. Please try again." } as never);
    render(<PlanDatesForm initial={SET} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save plan dates" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("Something went wrong.");
  });
});
