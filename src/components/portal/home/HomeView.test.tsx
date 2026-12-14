// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { HomeData } from "@/lib/portal/home/select";
import { quickLinks } from "@/lib/portal/home/links";
import { HomeView } from "./HomeView";

afterEach(cleanup);

const base: HomeData = {
  todayLabel: "Monday, January 4, 2027",
  theme: { month: "January", theme: "Consecration" },
  events: [
    { key: "a", title: "Prayer meeting", when: "Tuesday, January 5, 2027, 7:00 PM – 8:30 PM", ministry: "Church-wide", proposed: false },
    { key: "b", title: "Youth games night", when: "Friday, January 8, 2027, 7:00 PM – 9:00 PM", ministry: "Youth", proposed: true },
  ],
  churchPosts: [{ id: "c1", title: "Watch Night recap", excerpt: "Thank you.", date: "January 1, 2027", ministry: "Church-wide" }],
  ministryPosts: [{ id: "m1", title: "Choir rehearsal moves", excerpt: "Now Thursdays.", date: "January 2, 2027", ministry: "Worship" }],
  keyDates: [{ id: "k", date: "January 31, 2027", label: "All-staff meeting (proposed)" }],
  quickLinks: quickLinks({ planningFormUrl: "", brandFolderId: "f1" }),
};

describe("HomeView", () => {
  it("shows the month's theme with the Manifest priorities", () => {
    render(<HomeView data={base} />);
    expect(screen.getByRole("heading", { name: "Consecration" })).toBeTruthy();
    expect(screen.getByText("Manifest Growth")).toBeTruthy();
    expect(screen.getByText("Manifest Provision")).toBeTruthy();
    expect(screen.getByText("Manifest Impact")).toBeTruthy();
  });

  it("says when 2027 themes begin outside 2027", () => {
    render(<HomeView data={{ ...base, theme: null }} />);
    expect(screen.getByRole("heading", { name: "2027 themes begin in January" })).toBeTruthy();
  });

  it("labels proposed events and not approved ones", () => {
    render(<HomeView data={base} />);
    const week = screen.getByRole("region", { name: "This week" });
    const items = within(week).getAllByRole("listitem");
    expect(within(items[0]).queryByText("Proposed")).toBeNull();
    expect(within(items[1]).getByText("Proposed")).toBeTruthy();
  });

  it("shows empty states when RLS returns nothing", () => {
    render(<HomeView data={{ ...base, events: [], churchPosts: [], ministryPosts: [], keyDates: [] }} />);
    expect(screen.getByText("Nothing on the calendar in the next seven days")).toBeTruthy();
    expect(screen.getByText("No church-wide announcements yet")).toBeTruthy();
    expect(screen.getByText("No ministry updates yet")).toBeTruthy();
    expect(screen.getByText("No key dates coming up")).toBeTruthy();
  });

  it("hides the planning form link while its URL is empty", () => {
    render(<HomeView data={base} />);
    expect(screen.queryByRole("link", { name: /2027 planning form/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Brand & Media folder/ }).getAttribute("href")).toBe("/portal/files/f1");
  });

  it("opens the planning form in a new tab once it's set", () => {
    const data = { ...base, quickLinks: quickLinks({ planningFormUrl: "https://forms.example/plan", brandFolderId: null }) };
    render(<HomeView data={data} />);
    const link = screen.getByRole("link", { name: /2027 planning form/ });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("uses no em dashes in its copy", () => {
    const { container } = render(<HomeView data={{ ...base, events: [], churchPosts: [], ministryPosts: [], keyDates: [] }} />);
    expect(container.textContent).not.toContain("—");
  });
});
