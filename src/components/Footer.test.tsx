// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./SubscribeForm", () => ({ default: () => null }));

const { default: Footer } = await import("./Footer");

afterEach(cleanup);

describe("Footer", () => {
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
