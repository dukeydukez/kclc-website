// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement, type ElementType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeData } from "@/lib/portal/home/select";
import { quickLinks } from "@/lib/portal/home/links";
import { HomeView } from "./HomeView";

// Records which hrefs went through next/link (client navigation, prefetch).
const linked = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/portal/seen/actions", () => ({ markAllSeen: vi.fn() }));
vi.mock("@/lib/portal/push/actions", () => ({ savePushSubscription: vi.fn(), forgetPushDevice: vi.fn() }));
vi.mock("next/link", async (importOriginal) => {
  const real = (await importOriginal()) as { default: ElementType };
  return {
    default: (props: { href: string }) => {
      linked.push(String(props.href));
      return createElement(real.default, props);
    },
  };
});

afterEach(cleanup);

const base: HomeData = {
  todayLabel: "Monday, January 4, 2027",
  greeting: "Good morning, Keisha",
  theme: { month: "January", theme: "Consecration" },
  events: [
    { key: "a", title: "Prayer meeting", when: "Tuesday, January 5, 2027, 7:00 PM – 8:30 PM", ministry: "Church-wide", proposed: false, priority: "Manifest Growth" },
    { key: "b", title: "Youth games night", when: "Friday, January 8, 2027, 7:00 PM – 9:00 PM", ministry: "Youth", proposed: true, priority: null },
  ],
  churchPosts: [{ id: "c1", title: "Watch Night recap", excerpt: "Thank you.", date: "January 1, 2027", ministry: "Church-wide" }],
  ministryPosts: [{ id: "m1", title: "Choir rehearsal moves", excerpt: "Now Thursdays.", date: "January 2, 2027", ministry: "Worship" }],
  keyDates: [
    { id: "k", date: "January 31, 2027", label: "All-staff meeting", proposed: true, blackout: true },
    { id: "k2", date: "February 14, 2027", label: "Valentine’s banquet", proposed: false, blackout: false },
  ],
  quickLinks: quickLinks({ brandFolderId: "f1" }),
  people: [],
  plan: null,
  birthdays: [],
  whatsNew: {
    items: [{ section: "forum", id: "t1", title: "Parking after service", createdAt: new Date("2027-01-03T15:00:00Z"), href: "/portal/forum/t1" }],
    more: 0,
  },
};

describe("HomeView", () => {
  it("shows the birthday shout-out under the greeting on the day", () => {
    render(<HomeView data={{ ...base, birthdays: [{ id: "x", name: "Sis. Monique", isViewer: false }] }} />);
    expect(within(screen.getByRole("status")).getByText("Happy Birthday, Sis. Monique!")).toBeTruthy();
  });

  it("guard: has no shout-out on a day without birthdays", () => {
    render(<HomeView data={base} />);
    expect(screen.queryByText(/Happy Birthday/)).toBeNull();
  });

  it("shows the month's theme with the Manifest priorities", () => {
    render(<HomeView data={base} />);
    const hero = screen.getByRole("region", { name: "Consecration" });
    expect(within(hero).getByRole("heading", { name: "Consecration" })).toBeTruthy();
    const priorities = within(hero).getAllByRole("listitem").map((li) => li.textContent?.replace("·", "").trim());
    expect(priorities).toEqual(["Manifest Growth", "Manifest Provision", "Manifest Impact"]);
    expect(within(hero).queryAllByRole("button")).toHaveLength(0);
  });

  it("gives post title links a 44 px tap target", () => {
    render(<HomeView data={base} />);
    expect(screen.getByRole("link", { name: "Watch Night recap" }).className).toMatch(/\bmin-h-11\b/);
  });

  it("greets the person as the page heading", () => {
    render(<HomeView data={base} />);
    expect(screen.getByRole("heading", { level: 1, name: "Good morning, Keisha" })).toBeTruthy();
  });

  it("shows a Manifest priority chip on events that have one", () => {
    render(<HomeView data={base} />);
    const items = within(screen.getByRole("region", { name: "This week" })).getAllByRole("listitem");
    expect(within(items[0]).getByText("Manifest Growth")).toBeTruthy();
    expect(within(items[1]).queryByText(/Manifest/)).toBeNull();
  });

  it("hides Propose an event while the switch is off, keeping Open calendar", () => {
    render(<HomeView data={base} proposeEnabled={false} />);
    const week = screen.getByRole("region", { name: "This week" });
    expect(within(week).queryByRole("link", { name: "Propose an event" })).toBeNull();
    expect(within(week).getByRole("link", { name: "Open calendar" }).getAttribute("href")).toBe("/portal/calendar");
  });

  it("shows Propose an event once switched on", () => {
    render(<HomeView data={base} proposeEnabled />);
    const week = screen.getByRole("region", { name: "This week" });
    // One copy in the header from sm, one under the list on phones; CSS shows exactly one.
    const links = within(week).getAllByRole("link", { name: "Propose an event" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/portal/calendar/new", "/portal/calendar/new"]);
    expect(links[0].parentElement?.className).toBe("hidden sm:inline-flex");
    expect(links[1].parentElement?.className).toMatch(/\bsm:hidden\b/);
  });

  it("marks blackout key dates Reserved, the calendar's word, without repeating the date", () => {
    const thursday = { id: "w", date: "December 31, 2026", label: "Watch Night", proposed: false, blackout: true };
    render(<HomeView data={{ ...base, keyDates: [...base.keyDates, thursday] }} />);
    const items = within(screen.getByRole("region", { name: "Key dates" })).getAllByRole("listitem");
    expect(within(items[0]).getByText("Reserved: no other events")).toBeTruthy();
    expect(within(items[1]).queryByText(/Reserved/)).toBeNull();
    expect(within(items[2]).getByText("Reserved: no other events")).toBeTruthy();
    expect(within(items[2]).getAllByText(/December 31, 2026/)).toHaveLength(1);
    expect(screen.queryByText(/Blackout Sunday/)).toBeNull();
  });

  it("names the church-wide card Announcements", () => {
    render(<HomeView data={base} />);
    expect(screen.getByRole("region", { name: "Announcements" })).toBeTruthy();
  });

  it("shows a key date's proposed status as the Proposed pill", () => {
    render(<HomeView data={base} />);
    const items = within(screen.getByRole("region", { name: "Key dates" })).getAllByRole("listitem");
    expect(within(items[0]).getByText("All-staff meeting")).toBeTruthy();
    expect(within(items[0]).getByText("Proposed")).toBeTruthy();
    expect(within(items[1]).queryByText("Proposed")).toBeNull();
  });

  it("lays out all twelve 2027 themes and marks the current month", () => {
    render(<HomeView data={base} />);
    const strip = screen.getByRole("region", { name: "2027 monthly themes" });
    const months = within(strip).getAllByRole("listitem");
    expect(months).toHaveLength(12);
    expect(months[0].getAttribute("aria-current")).toBe("true");
    expect(months.filter((m) => m.getAttribute("aria-current")).length).toBe(1);
  });

  it("marks no month in the strip outside 2027", () => {
    render(<HomeView data={{ ...base, theme: null }} />);
    const months = within(screen.getByRole("region", { name: "2027 monthly themes" })).getAllByRole("listitem");
    expect(months.some((m) => m.getAttribute("aria-current"))).toBe(false);
  });

  it("hides the verse slot when the theme has no verse", () => {
    render(<HomeView data={base} />);
    expect(screen.queryByText(/\(KJV\)/)).toBeNull();
  });

  it("shows a theme verse labelled (KJV) when one is supplied", () => {
    const theme = { month: "January", theme: "Consecration", verse: { text: "Sanctify yourselves.", ref: "Joshua 3:5" } };
    render(<HomeView data={{ ...base, theme }} />);
    expect(screen.getByText("Sanctify yourselves.")).toBeTruthy();
    expect(screen.getByText("Joshua 3:5 (KJV)")).toBeTruthy();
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
    expect(screen.getByText("No announcements yet")).toBeTruthy();
    expect(screen.getByText("No ministry updates yet")).toBeTruthy();
    expect(screen.getByText("No key dates coming up")).toBeTruthy();
  });

  it("has no planning form link", () => {
    render(<HomeView data={base} />);
    expect(screen.queryByRole("link", { name: /planning form/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Brand & Media folder/ }).getAttribute("href")).toBe("/portal/files/f1");
  });

  it("routes internal quick links through next/link and loads static pages in full", () => {
    linked.length = 0;
    render(<HomeView data={base} />);
    expect(linked).toEqual(expect.arrayContaining(["/announcements", "/portal/files/f1"]));
    // The signature builder is a static file behind a rewrite: a plain link, full page load.
    expect(linked).not.toContain("/signature");
    expect(screen.getByRole("link", { name: /Email signature/ }).getAttribute("href")).toBe("/signature");
  });

  it("shows the 2027 plan card with the next date and each plan's label", () => {
    const plan = {
      dateLine: "Initial plans due January 11, 2027",
      plans: [{ ministryId: "m1", name: "Youth", label: "Not started", href: "/portal/plans/m1" }],
    };
    render(<HomeView data={{ ...base, plan }} />);
    const card = screen.getByRole("region", { name: "2027 plan" });
    expect(within(card).getByText("Initial plans due January 11, 2027")).toBeTruthy();
    expect(within(card).getByRole("link", { name: "Youth" }).getAttribute("href")).toBe("/portal/plans/m1");
    expect(within(card).getByText("Not started")).toBeTruthy();
  });

  it("gives a Draft in progress plan the gold pill on the Home card", () => {
    const plan = {
      dateLine: "Initial plans due January 11, 2027",
      plans: [
        { ministryId: "m1", name: "Media", label: "Draft in progress", href: "/portal/plans/m1" },
        { ministryId: "m2", name: "Prayer", label: "Not started", href: "/portal/plans/m2" },
      ],
    };
    render(<HomeView data={{ ...base, plan }} />);
    const card = screen.getByRole("region", { name: "2027 plan" });
    expect(within(card).getByText("Draft in progress").className).toMatch(/bg-gold/);
    expect(within(card).getByText("Not started").className).not.toMatch(/bg-gold/);
  });

  it("has no 2027 plan card when there's no plan", () => {
    render(<HomeView data={base} />);
    expect(screen.queryByRole("region", { name: "2027 plan" })).toBeNull();
  });

  it("uses no em dashes in its copy", () => {
    const { container } = render(<HomeView data={{ ...base, events: [], churchPosts: [], ministryPosts: [], keyDates: [] }} />);
    expect(container.textContent).not.toContain("—");
  });

  it("keeps each priorities middot with the item after it, never at a line end", () => {
    render(<HomeView data={base} />);
    const hero = screen.getByRole("region", { name: "Consecration" });
    const items = within(hero).getAllByRole("listitem");
    expect(items.map((li) => li.textContent?.trim().endsWith("·"))).toEqual([false, false, false]);
    expect(items.map((li) => li.textContent?.trim().startsWith("·"))).toEqual([false, true, true]);
  });

  it("wraps the priorities in a row inside a clipping box, so a line-leading middot is cut off", () => {
    // A row at every width keeps the 390 fold short enough for "This week".
    render(<HomeView data={base} />);
    const hero = screen.getByRole("region", { name: "Consecration" });
    const list = within(hero).getByRole("list");
    expect(list.className).toMatch(/(^| )flex-row( |$)/);
    expect(list.className).toMatch(/(^| )flex-wrap( |$)/);
    expect(list.className).toMatch(/(^| )-ml-4( |$)/);
    expect(list.parentElement?.className).toMatch(/\boverflow-hidden\b/);
    const dots = Array.from(list.querySelectorAll("[aria-hidden='true']"));
    expect(dots.length).toBe(2);
    for (const dot of dots) {
      expect(dot.parentElement?.className).toMatch(/\bwhitespace-nowrap\b/);
      expect(dot.parentElement?.className).toMatch(/\bpl-4\b/);
    }
  });

  it("lets a supplied KJV verse replace the planning instruction", () => {
    const instruction = /Plan this month’s ministry work/;
    render(<HomeView data={base} />);
    expect(screen.getByText(instruction)).toBeTruthy();
    cleanup();

    const theme = { month: "January", theme: "Consecration", verse: { text: "Sanctify yourselves.", ref: "Joshua 3:5" } };
    render(<HomeView data={{ ...base, theme }} />);
    expect(screen.getByText("Sanctify yourselves.")).toBeTruthy();
    expect(screen.queryByText(instruction)).toBeNull();
  });

  it("aligns the This week header on the text baseline", () => {
    render(<HomeView data={base} />);
    const heading = screen.getByRole("heading", { name: "This week" });
    expect(heading.closest("header")?.className).toContain("items-baseline");
  });

  it("shows Propose an event by default now the form exists", () => {
    render(<HomeView data={base} />);
    const week = screen.getByRole("region", { name: "This week" });
    // One copy in the header from sm, one under the list on phones; CSS shows exactly one.
    const links = within(week).getAllByRole("link", { name: "Propose an event" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/portal/calendar/new", "/portal/calendar/new"]);
    expect(links[0].parentElement?.className).toBe("hidden sm:inline-flex");
    expect(links[1].parentElement?.className).toMatch(/\bsm:hidden\b/);
  });

  it("shows no alerts card with the switch off", () => {
    render(<HomeView data={base} />);
    expect(screen.queryByText("Get alerts on this device")).toBeNull();
  });

  it("shows the alerts card when the page passes the switch on", () => {
    render(<HomeView data={base} push={{ enabled: true, vapidKey: null }} alertsPreview="ready" />);
    expect(screen.getByRole("region", { name: "Get alerts on this device" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on alerts" })).toBeTruthy();
  });
});
