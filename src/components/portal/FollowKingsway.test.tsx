// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FollowKingsway } from "./FollowKingsway";

afterEach(cleanup);

describe("FollowKingsway", () => {
  it("shows the heading and three links with accessible names", () => {
    render(<FollowKingsway tone="onNavy" />);
    expect(screen.getByText("Follow Kingsway")).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("aria-label"))).toEqual([
      "Kingsway on Instagram (opens in a new tab)",
      "Kingsway on Facebook (opens in a new tab)",
      "Kingsway on YouTube (opens in a new tab)",
    ]);
  });

  it("keeps list semantics in Safari with role=list", () => {
    render(<FollowKingsway tone="light" />);
    expect(screen.getByRole("list").getAttribute("role")).toBe("list");
  });

  it("names the list by its heading, uniquely per copy", () => {
    render(
      <>
        <FollowKingsway tone="onNavy" />
        <FollowKingsway tone="light" />
      </>,
    );
    const lists = screen.getAllByRole("list", { name: "Follow Kingsway" });
    expect(lists).toHaveLength(2);
    const ids = lists.map((ul) => ul.getAttribute("aria-labelledby"));
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(document.getElementById(id as string)?.textContent).toBe("Follow Kingsway");
  });

  it("opens each link in a new tab without leaking the opener", () => {
    render(<FollowKingsway tone="light" />);
    for (const a of screen.getAllByRole("link")) {
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toMatch(/\bnoopener\b/);
      expect(a.getAttribute("rel")).toMatch(/\bnoreferrer\b/);
    }
  });

  it("uses a gold focus ring on navy and a navy one on light surfaces", () => {
    const { unmount } = render(<FollowKingsway tone="onNavy" />);
    for (const a of screen.getAllByRole("link")) expect(a.className).toMatch(/\bfocus-visible:outline-gold\b/);
    unmount();
    render(<FollowKingsway tone="light" />);
    for (const a of screen.getAllByRole("link")) {
      expect(a.className).toMatch(/\bfocus-visible:outline-navy\b/);
      expect(a.className).not.toMatch(/outline-gold/);
    }
  });
});
