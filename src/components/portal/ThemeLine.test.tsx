// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeLine } from "./ThemeLine";

afterEach(cleanup);

describe("ThemeLine", () => {
  it("prints the month's theme from the home page's data", () => {
    render(<ThemeLine date={new Date("2027-03-10T15:00:00Z")} />);
    expect(screen.getByText("March theme: Life Management")).toBeTruthy();
  });

  it("falls back to the Manifest tag outside 2027", () => {
    render(<ThemeLine date={new Date("2026-12-14T15:00:00Z")} />);
    const line = screen.getByText("Manifest Growth · Manifest Provision · Manifest Impact");
    // Breaks only before a separator, so no line ends with "·".
    expect(line.textContent).toBe("Manifest\u00a0Growth ·\u00a0Manifest\u00a0Provision ·\u00a0Manifest\u00a0Impact");
  });

  it("uses gold on navy bands and burgundy elsewhere", () => {
    const { container, rerender } = render(<ThemeLine date={new Date("2027-01-04T15:00:00Z")} tone="navy" />);
    expect(container.querySelector("p")?.className).toMatch(/\btext-gold\b/);
    rerender(<ThemeLine date={new Date("2027-01-04T15:00:00Z")} />);
    expect(container.querySelector("p")?.className).toMatch(/\btext-burgundy\b/);
  });
});
