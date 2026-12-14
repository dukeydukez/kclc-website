// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/events" }));

const { default: ScrollToTop } = await import("./ScrollToTop");

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
});

describe("ScrollToTop", () => {
  it("shows a navy outline with a gold edge, so the ring reads on light pages and on the navy footer", () => {
    render(<ScrollToTop />);
    Object.defineProperty(document.documentElement, "scrollHeight", { value: 3000, configurable: true });
    act(() => {
      Object.defineProperty(window, "scrollY", { value: 2000, configurable: true });
      window.dispatchEvent(new Event("scroll"));
    });
    const button = screen.getByRole("button", { name: "Scroll to top" });
    expect(button.className.split(" ")).toEqual(
      expect.arrayContaining([
        "focus-visible:outline-2",
        "focus-visible:outline-offset-2",
        "focus-visible:outline-navy",
        "focus-visible:shadow-[0_0_0_6px_var(--color-gold)]",
      ]),
    );
    expect(button.className).not.toMatch(/\btransition-all\b/);
  });
});
