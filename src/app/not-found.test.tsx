// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/this-page-does-not-exist" }));

const { default: NotFound } = await import("./not-found");

afterEach(cleanup);

describe("404 page", () => {
  it("goes h1 then h2, with no h3 before the footer", () => {
    render(<NotFound />);
    const levels = screen.getAllByRole("heading").map((h) => h.tagName);
    expect(levels).toEqual(["H1", "H2"]);
  });

  it("asks the site nav for its solid state", () => {
    const { container } = render(<NotFound />);
    expect(container.querySelector("[data-solid-nav]")).toBeTruthy();
  });

  it("keeps the last two words of the line together", () => {
    const { container } = render(<NotFound />);
    const lines = Array.from(container.querySelectorAll("p")).map((p) => p.textContent ?? "");
    expect(lines.some((t) => t.endsWith("out of\u00a0date."))).toBe(true);
  });
});
