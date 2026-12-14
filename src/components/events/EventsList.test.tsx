// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicOccurrence } from "@/lib/events/view";
import EventsList from "./EventsList";

afterEach(cleanup);

const carols: PublicOccurrence = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Carol service",
  summary: "Join us for carols by candlelight.",
  startsAt: new Date("2027-01-10T15:00:00Z"),
  endsAt: new Date("2027-01-10T17:00:00Z"),
  allDay: false,
  location: "Main church area",
  ministry: "Youth",
};

describe("EventsList", () => {
  it("EventsList renders the empty state copy with a link to /visit", () => {
    render(<EventsList items={[]} />);
    expect(screen.getByText(/No public events are on the calendar right now\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Join us on Sunday." }).getAttribute("href")).toBe("/visit");
  });

  it("lists events under their month with the date and time range, title, place, ministry and summary", () => {
    render(<EventsList items={[carols]} />);
    const month = screen.getByRole("region", { name: "January 2027" });
    const item = within(month).getByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Carol service" })).toBeTruthy();
    expect(item.textContent).toContain("Sunday, January 10, 2027, 10:00 AM – 12:00 PM");
    expect(item.textContent).toContain("Main church area");
    expect(item.textContent).toContain("Youth");
    expect(item.textContent).toContain("Join us for carols by candlelight.");
    expect(item.querySelector("time")?.getAttribute("dateTime")).toBe("2027-01-10T15:00:00.000Z");
  });

  it("leaves out a missing place, ministry and summary", () => {
    render(<EventsList items={[{ ...carols, location: null, ministry: null, summary: null }]} />);
    const item = screen.getByRole("listitem");
    expect(item.querySelectorAll("p")).toHaveLength(1); // the date line only
  });

  it("gives each occurrence of a repeating event its own row", () => {
    const next = { ...carols, startsAt: new Date("2027-01-17T15:00:00Z"), endsAt: new Date("2027-01-17T17:00:00Z") };
    render(<EventsList items={[carols, next]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});
