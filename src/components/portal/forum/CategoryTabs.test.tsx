// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategoryGuidance, CategoryTabs, forumListHref } from "./CategoryTabs";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});

afterEach(cleanup);

describe("CategoryTabs", () => {
  it("wraps the six chips instead of scrolling them past the edge", () => {
    render(<CategoryTabs basePath="/portal/forum" current={null} />);
    const nav = screen.getByRole("navigation", { name: "Forum categories" });
    expect(nav.className).not.toMatch(/overflow-x-auto/);
    expect(nav.querySelector("ul")?.className).toMatch(/\bflex-wrap\b/);
    expect(screen.getAllByRole("link")).toHaveLength(6);
  });

  it("sets the Prayer & Needs guidance at the 56ch intro measure", () => {
    render(<CategoryGuidance category="prayer" />);
    expect(screen.getByText(/private details/).closest("p")?.className).toMatch(/max-w-\[56ch\]/);
  });
});

describe("forumListHref", () => {
  it("keeps q with category and page", () => {
    expect(forumListHref("/portal/forum", "prayer", 2, "good news")).toBe("/portal/forum?category=prayer-and-needs&page=2&q=good+news");
    expect(forumListHref("/portal/forum", null, 1, "x y")).toBe("/portal/forum?q=x+y");
    expect(forumListHref("/portal/forum", null)).toBe("/portal/forum");
  });
});
