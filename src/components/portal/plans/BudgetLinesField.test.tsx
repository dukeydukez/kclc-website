// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { BudgetLine } from "@/lib/portal/plans/content";
import { BudgetLinesField } from "./fields/BudgetLinesField";

function Harness({ initial = [] }: { initial?: BudgetLine[] }) {
  const [lines, setLines] = useState<BudgetLine[]>(initial);
  return <BudgetLinesField id="budgetLines" label="Proposed budget items" lines={lines} onChange={setLines} />;
}

afterEach(cleanup);

describe("BudgetLinesField", () => {
  it("shows the Budget note above the lines", () => {
    render(<Harness />);
    expect(screen.getByText("Listing a cost here doesn’t mean it’s approved.")).toBeTruthy();
  });

  it("adds a line and keeps a live total as the cost is typed", () => {
    render(<Harness />);
    expect(screen.getByTestId("budget-total").textContent).toContain("$0.00");
    fireEvent.click(screen.getByRole("button", { name: "Add a budget line" }));
    fireEvent.change(screen.getByLabelText("Estimated cost"), { target: { value: "$1,200.50" } });
    expect(screen.getByTestId("budget-total").textContent).toContain("$1,200.50");
  });

  it("shows the money error next to an invalid amount", () => {
    render(<Harness initial={[{ item: "Snacks" }]} />);
    const cost = screen.getByLabelText("Estimated cost");
    fireEvent.change(cost, { target: { value: "12abc" } });
    const error = screen.getByText("Enter an amount in dollars, like 1,200.");
    expect(cost.getAttribute("aria-invalid")).toBe("true");
    expect(cost.getAttribute("aria-describedby")).toContain(error.id);
    expect(screen.getByTestId("budget-total").textContent).toContain("$0.00");
  });

  it("removes a line", () => {
    render(<Harness initial={[{ item: "Snacks", costCents: 500 }, { item: "Bus", costCents: 1000 }]} />);
    expect(screen.getByTestId("budget-total").textContent).toContain("$15.00");
    fireEvent.click(screen.getByRole("button", { name: "Remove budget line 1" }));
    expect(screen.getByTestId("budget-total").textContent).toContain("$10.00");
    expect((screen.getByLabelText("Item/initiative") as HTMLInputElement).value).toBe("Bus");
  });
});
