// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BirthdayShoutout } from "./BirthdayShoutout";

afterEach(cleanup);

describe("BirthdayShoutout", () => {
  it("renders nothing when nobody has a birthday today", () => {
    const { container } = render(<BirthdayShoutout people={[]} />);
    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("wishes each person happy birthday by name, inside one status region", () => {
    render(
      <BirthdayShoutout
        people={[
          { id: "a", name: "Sis. Monique", isViewer: false },
          { id: "b", name: "Samuel", isViewer: false },
        ]}
      />,
    );
    const status = screen.getByRole("status");
    expect(within(status).getByText("Happy Birthday, Sis. Monique!")).toBeTruthy();
    expect(within(status).getByText("Happy Birthday, Samuel!")).toBeTruthy();
    expect(status.textContent).not.toContain("glad God gave you");
  });

  it("names the list with a visually hidden heading for screen readers", () => {
    render(<BirthdayShoutout people={[{ id: "a", name: "Ann", isViewer: false }]} />);
    const heading = screen.getByRole("heading", { name: "Birthdays today" });
    expect(heading.className).toMatch(/\bsr-only\b/);
    expect(within(screen.getByRole("status")).getByRole("heading", { name: "Birthdays today" })).toBe(heading);
  });

  it("adds a line from the church on the viewer's own card only", () => {
    render(
      <BirthdayShoutout
        people={[
          { id: "me", name: "Keisha", isViewer: true },
          { id: "b", name: "Samuel", isViewer: false },
        ]}
      />,
    );
    const mine = screen.getByText("Happy Birthday, Keisha!").closest("li") as HTMLElement;
    expect(within(mine).getByText("We see you, and we\u2019re glad God gave you to Kingsway.")).toBeTruthy();
    const theirs = screen.getByText("Happy Birthday, Samuel!").closest("li") as HTMLElement;
    expect(theirs.textContent).not.toContain("glad God gave you");
  });

  it("drops the name, not the wish, when there is no name to show", () => {
    render(<BirthdayShoutout people={[{ id: "a", name: "", isViewer: false }]} />);
    expect(screen.getByText("Happy Birthday!")).toBeTruthy();
  });

  it("animates only transform and opacity, and holds still for reduced motion", () => {
    render(<BirthdayShoutout people={[{ id: "a", name: "Ann", isViewer: false }]} />);
    const html = screen.getByRole("status").outerHTML;
    expect(html).not.toMatch(/transition-all/);
    expect(html).toMatch(/motion-safe:animate-/);
    expect(html).not.toMatch(/(^|\s)animate-/);
  });
});
