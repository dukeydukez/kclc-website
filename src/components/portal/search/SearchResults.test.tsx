// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchGroups, SearchHit } from "@/lib/portal/search/load";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("server-only", () => ({}));

import { SearchResults } from "./SearchResults";

afterEach(cleanup);

// Dec 14, 2026 at 3:30 PM Toronto (EST).
const NOW = new Date("2026-12-14T20:30:00Z");
const hit = (section: SearchHit["section"], id: string, title: string, at = "2026-12-12T15:00:00Z"): SearchHit => ({
  section, id, title, at: new Date(at), href: section === "updates" ? `/portal/updates#post-${id}` : `/portal/${section}/${id}`,
});
const none: SearchGroups = {
  updates: { hits: [], more: false },
  calendar: { hits: [], more: false },
  forum: { hits: [], more: false },
};
const all: SearchGroups = {
  updates: { hits: [hit("updates", "p1", "Watch Night recap")], more: false },
  calendar: { hits: [hit("calendar", "e1", "Prayer breakfast", "2027-01-10T15:00:00Z")], more: false },
  forum: { hits: [hit("forum", "t1", "Parking after service")], more: false },
};

describe("SearchResults", () => {
  it("leaves the page's h1 to SearchHeader", () => {
    render(<SearchResults q="choir" groups={all} now={NOW} />);
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
  });

  it("groups in Updates, Events, Forum order", () => {
    render(<SearchResults q="choir" groups={all} now={NOW} />);
    const names = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(names).toEqual(["Updates", "Events", "Forum"]);
  });

  it("links each result where the What's New card links, with its date", () => {
    render(<SearchResults q="choir" groups={all} now={NOW} />);
    expect(screen.getByRole("link", { name: "Watch Night recap" }).getAttribute("href")).toBe("/portal/updates#post-p1");
    expect(screen.getByRole("link", { name: "Prayer breakfast" }).getAttribute("href")).toBe("/portal/calendar/e1");
    expect(screen.getByRole("link", { name: "Parking after service" }).getAttribute("href")).toBe("/portal/forum/t1");
    expect(screen.getAllByText("December 12")).toHaveLength(2);
    expect(screen.getByText("January 10, 2027")).toBeTruthy();
  });

  it("leaves out empty groups", () => {
    render(<SearchResults q="choir" groups={{ ...none, calendar: all.calendar }} now={NOW} />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Events"]);
  });

  it("shows “Nothing matches” when all are empty", () => {
    render(<SearchResults q="zzz" groups={none} now={NOW} />);
    expect(screen.getByText("Nothing matches “zzz”.")).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
  });

  it("shows See all forum results only when forum has more", () => {
    const { rerender } = render(<SearchResults q="choir" groups={all} now={NOW} />);
    expect(screen.queryByRole("link", { name: "See all forum results" })).toBeNull();
    rerender(<SearchResults q="choir loft" groups={{ ...all, forum: { ...all.forum, more: true } }} now={NOW} />);
    expect(screen.getByRole("link", { name: "See all forum results" }).getAttribute("href")).toBe("/portal/forum?q=choir+loft");
  });

  it("styles See all forum results like the Home \"All …\" links: burgundy, inside the card, under a rule", () => {
    render(<SearchResults q="choir loft" groups={{ ...all, forum: { ...all.forum, more: true } }} now={NOW} />);
    const link = screen.getByRole("link", { name: "See all forum results" });
    expect(link.className).toMatch(/text-burgundy/);
    expect(link.parentElement?.className).toMatch(/border-t/);
    expect(link.closest("section")?.querySelector("ul")?.parentElement?.contains(link)).toBe(true);
  });

  it("doesn't offer the forum link when only updates have more", () => {
    render(<SearchResults q="choir" groups={{ ...all, updates: { ...all.updates, more: true } }} now={NOW} />);
    expect(screen.queryByRole("link", { name: "See all forum results" })).toBeNull();
  });
});
