// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("./ServiceCountdown", () => ({ default: () => <p>Next Service in</p> }));

const { default: Navigation } = await import("./Navigation");

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
});

const scrollTo = (y: number) =>
  act(() => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    window.dispatchEvent(new Event("scroll"));
  });

describe("Navigation", () => {
  it("links Events to /events", () => {
    render(<Navigation />);
    expect(screen.getByRole("link", { name: "Events" }).getAttribute("href")).toBe("/events");
  });

  it("never uses transition-all; it animates only opacity and transform", () => {
    const { container } = render(<Navigation />);
    const all = [container, ...container.querySelectorAll("*")];
    expect(all.filter((el) => /\btransition-all\b/.test(el.getAttribute("class") ?? ""))).toEqual([]);
    const fill = container.querySelector("[data-nav-fill]") as HTMLElement;
    expect(fill.className).toMatch(/\btransition-opacity\b/);
    const bar = container.querySelector("[data-countdown-bar]") as HTMLElement;
    expect(bar.className).toMatch(/transition-\[opacity,transform\]/);
  });

  it("keeps the countdown bar hidden, out of the tab order and positioned under the nav until the page scrolls", () => {
    const { container } = render(<Navigation />);
    const fill = container.querySelector("[data-nav-fill]") as HTMLElement;
    const bar = container.querySelector("[data-countdown-bar]") as HTMLElement;
    expect(bar.className).toMatch(/\babsolute\b/);
    expect(bar.className).toMatch(/\btop-full\b/);
    expect(bar.hasAttribute("inert")).toBe(true);
    expect(bar.className).toMatch(/\bopacity-0\b/);
    expect(bar.className).toMatch(/-translate-y-full/);
    expect(fill.className).toMatch(/\bopacity-0\b/);

    scrollTo(5000);
    expect(bar.hasAttribute("inert")).toBe(false);
    expect(bar.className).toMatch(/\bopacity-100\b/);
    expect(bar.className).toMatch(/\btranslate-y-0\b/);
    expect(fill.className).toMatch(/\bopacity-100\b/);
  });
});
