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
  it("with no events at all, shows one plain line and the one action, a link to /visit", () => {
    render(<EventsList items={[]} />);
    expect(screen.getByText("No public events are on the calendar right now.")).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("/visit");
    expect(screen.queryByText(/Join us on Sunday/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Every week" })).toBeNull();
  });

  it("lists events under their month with the date and time range, title, place, ministry and summary", () => {
    render(<EventsList items={[carols]} />);
    const month = screen.getByRole("region", { name: "January 2027" });
    const item = within(month).getByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Carol service" })).toBeTruthy();
    expect(item.textContent).toContain("Sunday, January 10, 10:00 AM – 12:00 PM");
    expect(item.textContent).not.toContain("2027,");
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

  it("gives each occurrence of an event that repeats only twice its own row", () => {
    const next = { ...carols, startsAt: new Date("2027-01-17T15:00:00Z"), endsAt: new Date("2027-01-17T17:00:00Z") };
    render(<EventsList items={[carols, next]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("region", { name: "Every week" })).toBeNull();
  });

  const week = (n: number) => ({
    ...carols,
    title: "Sunday worship",
    ministry: null,
    startsAt: new Date(Date.parse("2027-01-10T15:00:00Z") + n * 7 * 86_400_000),
    endsAt: new Date(Date.parse("2027-01-10T17:00:00Z") + n * 7 * 86_400_000),
  });
  const drive = { ...carols, id: "d", title: "Community food drive", startsAt: new Date("2027-01-23T05:00:00Z"), endsAt: new Date("2027-01-24T05:00:00Z"), allDay: true };

  it("lists a weekly event once in an Every week block above the months, and only one-off events by month", () => {
    render(<EventsList items={[week(0), week(1), drive, week(2), week(3)]} />);
    const block = screen.getByRole("region", { name: "Every week" });
    expect(within(block).getAllByRole("listitem")).toHaveLength(1);
    expect(within(block).getByRole("listitem").textContent).toContain("Sundays, 10:00 AM");
    expect(within(block).getByRole("heading", { name: "Sunday worship" })).toBeTruthy();
    const month = screen.getByRole("region", { name: "January 2027" });
    expect(within(month).getAllByRole("listitem").map((li) => within(li).getByRole("heading").textContent)).toEqual(["Community food drive"]);
    expect(block.compareDocumentPosition(month) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("with only weekly events, shows the Every week block and says nothing special is on", () => {
    render(<EventsList items={[week(0), week(1), week(2)]} />);
    expect(screen.getByRole("region", { name: "Every week" })).toBeTruthy();
    expect(screen.getByText("Nothing special on the calendar right now.")).toBeTruthy();
    expect(screen.queryByText(/No public events/)).toBeNull();
  });
});
