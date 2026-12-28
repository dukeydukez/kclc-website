// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ViewEndedNotice } from "./ViewEndedNotice";

afterEach(cleanup);

describe("ViewEndedNotice", () => {
  it("renders exactly “View as ended after 30 minutes.” once", () => {
    const { container } = render(<ViewEndedNotice />);
    expect(screen.getAllByText("View as ended after 30 minutes.")).toHaveLength(1);
    expect(container.textContent?.split("View as ended after 30 minutes.").length).toBe(2);
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("goes away when dismissed, with a 44 px button", () => {
    render(<ViewEndedNotice />);
    const button = screen.getByRole("button", { name: "Dismiss" });
    expect(button.className).toMatch(/\bmin-h-11\b/);
    fireEvent.click(button);
    expect(screen.queryByText("View as ended after 30 minutes.")).toBeNull();
  });
});
