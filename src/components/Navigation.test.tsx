// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

  it("gives the countdown bar its own glass and shadow, so no seam shows between it and the nav", () => {
    const { container } = render(<Navigation />);
    const bar = container.querySelector("[data-countdown-bar]") as HTMLElement;
    expect(bar.className).toMatch(/\bbackdrop-blur-md\b/);
    // The shadow only when the bar has content (some pages render no countdown).
    expect(bar.className).toMatch(/\[&:has\(>\*\)\]:shadow-\[0_4px_20px_rgb\(0_0_0\/0\.3\)\]/);
    // ...and the nav fill drops its own shadow while a countdown sits under it.
    const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");
    expect(css).toMatch(/nav:has\(\[data-countdown-bar\] > \*\) \[data-nav-fill\]\s*\{\s*box-shadow:\s*none;/);
  });
});

describe("Navigation focus", () => {
  const GOLD = ["focus-visible:outline-2", "focus-visible:outline-offset-2", "focus-visible:outline-gold"];

  it("gives the logo the footer's 2px gold outline at a 2px offset, since the header is navy or a dark hero", () => {
    render(<Navigation />);
    const logo = screen.getByRole("link", { name: "Kingsway Community Life Centre" });
    expect(logo.className.split(" ")).toEqual(expect.arrayContaining(GOLD));
  });

  it("gives Open menu the gold outline and a 44px target", () => {
    render(<Navigation />);
    const menu = screen.getByRole("button", { name: "Open menu" });
    expect(menu.className.split(" ")).toEqual(expect.arrayContaining([...GOLD, "h-11", "w-11"]));
  });
});
