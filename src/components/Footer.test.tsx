// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./SubscribeForm", () => ({ default: () => null }));

const { default: Footer } = await import("./Footer");

afterEach(cleanup);

describe("Footer", () => {
  it("gives every footer link the gold 2px focus outline at a 2px offset, readable on navy", () => {
    const { container } = render(<Footer />);
    const links = [...container.querySelectorAll("a")];
    expect(links.length).toBeGreaterThan(10);
    for (const a of links) {
      expect(a.className).toMatch(/\bfocus-visible:outline-2\b/);
      expect(a.className).toMatch(/\bfocus-visible:outline-offset-2\b/);
      expect(a.className).toMatch(/\bfocus-visible:outline-gold\b/);
    }
  });

  it("uses h2 for its section headings, so a page h1 is never followed straight by an h3", () => {
    render(<Footer />);
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent?.trim())).toEqual([
      "Stay Connected",
      "About KCLC",
      "Quick Links",
      "Service Times",
      "Connect",
    ]);
  });

  it("links Staff Portal to /portal", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Staff Portal" }).getAttribute("href")).toBe("/portal");
  });

  it("links Events to /events", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Events" }).getAttribute("href")).toBe("/events");
  });

  it("links the three social accounts, in a new tab", () => {
    render(<Footer />);
    const hrefs = ["Instagram", "Facebook", "YouTube"].map((name) => {
      const a = screen.getByRole("link", { name });
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
      return a.getAttribute("href");
    });
    expect(hrefs).toEqual([
      "https://instagram.com/kclcministries",
      "https://facebook.com/kclcministries",
      "https://youtube.com/@KingswayCommunityLifeCentre",
    ]);
  });
});
