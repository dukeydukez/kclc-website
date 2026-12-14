// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { NewEvent } from "@/lib/portal/seen/sections";
import { NewSinceVisit } from "./NewSinceVisit";

afterEach(cleanup);

const event = (id: string, title: string, startsAt: string, allDay = false): NewEvent => ({
  id, title, startsAt: new Date(startsAt), allDay, createdAt: new Date("2026-12-14T15:00:00Z"), href: `/portal/calendar/${id}`,
});

describe("NewSinceVisit", () => {
  it("renders nothing when nothing is new", () => {
    const { container } = render(<NewSinceVisit items={[]} more={0} />);
    expect(container.innerHTML).toBe("");
  });

  it("lists each new event with its date and a link, in the order given", () => {
    render(
      <NewSinceVisit
        items={[event("e1", "Youth retreat", "2027-02-06T15:00:00Z", true), event("e2", "Prayer breakfast", "2027-01-09T13:00:00Z")]}
        more={0}
      />,
    );
    const region = screen.getByRole("region", { name: "New since your last visit" });
    const links = Array.from(region.querySelectorAll("a"));
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Youth retreat", "/portal/calendar/e1"],
      ["Prayer breakfast", "/portal/calendar/e2"],
    ]);
    expect(region.textContent).toContain("Saturday, February 6, 2027");
    expect(region.textContent).toContain("Saturday, January 9, 2027, 8:00 AM");
    expect(region.textContent).not.toContain("more");
  });

  it("says how many more there are", () => {
    render(<NewSinceVisit items={[event("e1", "Youth retreat", "2027-02-06T15:00:00Z")]} more={3} />);
    expect(screen.getByText("and 3 more")).toBeTruthy();
  });
});
