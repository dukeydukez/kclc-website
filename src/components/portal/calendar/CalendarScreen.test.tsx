// @vitest-environment jsdom
// The "2027 priorities" chips carry this month's counts only for a 2027 month
// that loaded. Anywhere else they're plain names, never a false "· 0".
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { previewMonth } from "@/app/portal/preview/calendar/fixtures";
import { CalendarScreen } from "./CalendarScreen";

afterEach(cleanup);

const base = { basePath: "/portal/calendar", proposeHref: "/portal/calendar/new", tab: "month" as const, leadership: true };

const chips = () =>
  Array.from(screen.getByRole("list", { name: "2027 priorities" }).querySelectorAll("li")).map((li) => li.textContent);

const PLAIN = ["Manifest Growth", "Manifest Provision", "Manifest Impact"];

describe("CalendarScreen priority counts", () => {
  it("shows counts in a 2027 month (March)", () => {
    render(<CalendarScreen {...base} month="2027-03" screen={previewMonth()} />);
    expect(chips()).toEqual([
      "Manifest Growth · 5, 5 events this month",
      "Manifest Provision · 5, 5 events this month",
      "Manifest Impact · 2, 2 events this month",
    ]);
  });

  it("shows plain names in a month outside 2027 (December 2026), even with tagged events", () => {
    const march = previewMonth();
    const december = {
      ...march,
      month: "2026-12",
      items: march.items.map((i) => ({ ...i, dayKeys: i.dayKeys.map((d) => d.replace("2027-03", "2026-12")) })),
    };
    render(<CalendarScreen {...base} month="2026-12" screen={december} />);
    expect(chips()).toEqual(PLAIN);
  });

  it("shows plain names, never a zero, when the month fails to load", () => {
    render(<CalendarScreen {...base} month="2027-03" error="We couldn’t load the calendar." />);
    expect(chips()).toEqual(PLAIN);
    expect(screen.getByRole("list", { name: "2027 priorities" }).textContent).not.toMatch(/·|events? this month/);
  });
});

describe("CalendarScreen new since your last visit", () => {
  const fresh = {
    items: [{ id: "e9", title: "Youth retreat", startsAt: new Date("2027-02-06T15:00:00Z"), allDay: true, createdAt: new Date(), href: "/portal/calendar/e9" }],
    more: 0,
  };

  it("shows the panel on the month tab when events are new", () => {
    render(<CalendarScreen {...base} month="2026-12" screen={previewMonth()} newEvents={fresh} />);
    expect(screen.getByRole("region", { name: "New since your last visit" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Youth retreat" }).getAttribute("href")).toBe("/portal/calendar/e9");
  });

  it("hides the panel when nothing is new", () => {
    render(<CalendarScreen {...base} month="2026-12" screen={previewMonth()} newEvents={{ items: [], more: 0 }} />);
    expect(screen.queryByRole("region", { name: "New since your last visit" })).toBeNull();
  });
});
