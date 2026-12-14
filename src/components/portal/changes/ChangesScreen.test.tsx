// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PortalChange } from "@/lib/portal/changes/entries";
import { ChangesScreen } from "./ChangesScreen";

afterEach(cleanup);

const WITH_LINK: PortalChange = {
  at: "2026-12-14T17:40:00-05:00",
  title: "React to forum posts",
  body: "Tap a reaction under any post.",
  href: "/portal/forum",
};
const NO_LINK: PortalChange = {
  at: "2026-12-14T09:00:00-05:00",
  title: "A quiet fix",
  body: "Something small got better.",
};
const OLDER: PortalChange = {
  at: "2026-12-10T12:00:00-05:00",
  title: "Older change",
  body: "From earlier in the week.",
};

const ASK_HREF = "/portal/forum/new?category=ideas";
const ASK_LINE = "Tell us what would make the portal easier. When we build it, it shows up here.";

describe("ChangesScreen", () => {
  it("renders the title and eyebrow", () => {
    render(<ChangesScreen entries={[WITH_LINK]} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("What’s new in the portal");
    expect(screen.getByText("Portal updates")).toBeTruthy();
    expect(screen.queryByText("Staff portal")).toBeNull();
  });

  it("renders one h2 per day with a time element", () => {
    const { container } = render(<ChangesScreen entries={[WITH_LINK, NO_LINK, OLDER]} />);
    const days = screen.getAllByRole("heading", { level: 2 });
    expect(days.map((h) => h.textContent)).toEqual(["December 14, 2026", "December 10, 2026"]);
    const time = within(days[0]).getByText("December 14, 2026");
    expect(time.tagName).toBe("TIME");
    expect(time.getAttribute("datetime")).toBe("2026-12-14");
    expect(container.querySelectorAll("time").length).toBe(2);
  });

  it("renders each entry as an h3 with its body", () => {
    render(<ChangesScreen entries={[WITH_LINK, NO_LINK]} />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([WITH_LINK.title, NO_LINK.title]);
    expect(screen.getByText(WITH_LINK.body)).toBeTruthy();
    expect(screen.getByText(NO_LINK.body)).toBeTruthy();
  });

  it("links an entry with an href, naming the entry, and no link without one", () => {
    render(<ChangesScreen entries={[WITH_LINK, NO_LINK]} />);
    const tryIt = screen.getByRole("link", { name: "Try it: React to forum posts" });
    expect(tryIt.getAttribute("href")).toBe("/portal/forum");
    expect(screen.queryByRole("link", { name: /A quiet fix/ })).toBeNull();
    expect(screen.getAllByRole("link", { name: /Try it/ }).length).toBe(1);
  });

  it("offers Ask for a feature with its line", () => {
    render(<ChangesScreen entries={[WITH_LINK]} />);
    expect(screen.getByRole("link", { name: "Ask for a feature" }).getAttribute("href")).toBe(ASK_HREF);
    expect(screen.getByText(ASK_LINE)).toBeTruthy();
  });

  it("puts the ask line in the header, under the button, in the same column", () => {
    render(<ChangesScreen entries={[WITH_LINK]} />);
    const button = screen.getByRole("link", { name: "Ask for a feature" });
    const line = screen.getByText(ASK_LINE);
    const column = button.parentElement as HTMLElement;
    expect(column.contains(line)).toBe(true);
    expect(column.className).toContain("max-w-xs");
    expect(button.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.closest("header")).not.toBeNull();
  });

  it("caps entry body width near 65 characters", () => {
    render(<ChangesScreen entries={[WITH_LINK]} />);
    expect(screen.getByText(WITH_LINK.body).className).toContain("max-w-[65ch]");
  });

  it("shows an empty state and still the Ask button with no entries", () => {
    render(<ChangesScreen entries={[]} />);
    expect(screen.getByText("Nothing new yet")).toBeTruthy();
    expect(screen.getByText("New portal features will be listed here.")).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 }).length).toBe(0);
    expect(screen.getByRole("link", { name: "Ask for a feature" }).getAttribute("href")).toBe(ASK_HREF);
  });

  it("never credits a requester", () => {
    const { container } = render(<ChangesScreen entries={[WITH_LINK, NO_LINK, OLDER]} />);
    expect(container.textContent).not.toContain("Requested by");
  });

  it("says how many entries in a day began as staff ideas, with the right plural", () => {
    const one = { ...WITH_LINK, asked: true as const };
    const two = { ...NO_LINK, asked: true as const };
    const { rerender } = render(<ChangesScreen entries={[one, OLDER]} />);
    expect(screen.getByText("1 of these began as a staff idea.")).toBeTruthy();
    expect(screen.queryByText(/staff ideas/)).toBeNull();
    rerender(<ChangesScreen entries={[one, two, OLDER]} />);
    expect(screen.getByText("2 of these began as staff ideas.")).toBeTruthy();
    expect(screen.getAllByText(/began as a? ?staff/).length).toBe(1);
  });

  it("shows no staff-idea line for a day with none, and never points at one entry", () => {
    const { container } = render(<ChangesScreen entries={[WITH_LINK, NO_LINK]} />);
    expect(container.textContent).not.toMatch(/staff idea/);
    expect(container.textContent).not.toMatch(/You asked/);
  });
});
