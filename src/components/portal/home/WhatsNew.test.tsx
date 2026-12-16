// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WhatsNewItem } from "@/lib/portal/seen/sections";

const markAllSeen = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/seen/actions", () => ({ markAllSeen }));

import { SEEN_EVENT } from "@/lib/portal/seen/events";
import { WhatsNew } from "./WhatsNew";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Dec 14, 2026 at 3:30 PM Toronto (EST, UTC-5).
const NOW = new Date("2026-12-14T20:30:00Z");

const event: WhatsNewItem = {
  section: "calendar",
  id: "e1",
  title: "Prayer breakfast",
  createdAt: new Date("2026-12-14T20:12:00Z"),
  href: "/portal/calendar/e1",
};
const post: WhatsNewItem = {
  section: "updates",
  id: "p1",
  title: "Watch Night recap",
  createdAt: new Date("2026-12-12T15:00:00Z"),
  href: "/portal/updates#post-p1",
};
const thread: WhatsNewItem = {
  section: "forum",
  id: "t1",
  title: "Parking after service",
  createdAt: new Date("2026-12-13T15:00:00Z"),
  href: "/portal/forum/t1",
};

describe("WhatsNew", () => {
  it("shows the search box when there are items and when caught up", () => {
    const { unmount } = render(<WhatsNew items={[post]} more={0} now={NOW} />);
    const box = screen.getByRole("searchbox", { name: "Search the portal" }) as HTMLInputElement;
    expect(box.placeholder).toBe("Search the portal");
    expect(box.name).toBe("q");
    expect(box.closest("form")?.getAttribute("action")).toBe("/portal/search");
    expect(box.closest("form")?.getAttribute("method")).toBe("get");
    unmount();
    render(<WhatsNew items={[]} more={0} now={NOW} />);
    expect(screen.getByText("You’re all caught up.")).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Search the portal" })).toBeTruthy();
  });

  it("lists items with their section label and link", () => {
    render(<WhatsNew items={[event, post, thread]} more={0} now={NOW} />);
    expect(screen.getByRole("heading", { name: "New since your last visit" })).toBeTruthy();
    expect(screen.getByText("Event")).toBeTruthy();
    expect(screen.getByText("Update")).toBeTruthy();
    expect(screen.getByText("Thread")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Prayer breakfast" }).getAttribute("href")).toBe("/portal/calendar/e1");
    expect(screen.getByRole("link", { name: "Watch Night recap" }).getAttribute("href")).toBe("/portal/updates#post-p1");
  });

  it("shows \"You're all caught up.\" and no button when empty", () => {
    render(<WhatsNew items={[]} more={0} now={NOW} />);
    expect(screen.getByText("You’re all caught up.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark all as seen" })).toBeNull();
  });

  it("says where the extra items are, with each section name linking to it", () => {
    render(<WhatsNew items={[event]} more={4} moreBySection={{ updates: 2, calendar: 0, forum: 2 }} now={NOW} />);
    expect(screen.getByText("4 more:")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Updates" }).getAttribute("href")).toBe("/portal/updates");
    expect(screen.getByRole("link", { name: "Forum" }).getAttribute("href")).toBe("/portal/forum");
    expect(screen.queryByRole("link", { name: "Calendar" })).toBeNull();
  });

  it("falls back to \"and N more\" when the split is unknown", () => {
    render(<WhatsNew items={[event]} more={4} now={NOW} />);
    expect(screen.getByText("and 4 more")).toBeTruthy();
  });

  it("orders the card: items, more line, Mark all as seen, then search", () => {
    render(<WhatsNew items={[event]} more={2} moreBySection={{ updates: 2, calendar: 0, forum: 0 }} now={NOW} />);
    const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const item = screen.getByRole("link", { name: "Prayer breakfast" });
    const more = screen.getByText("2 more:");
    const mark = screen.getByRole("button", { name: "Mark all as seen" });
    const box = screen.getByRole("searchbox", { name: "Search the portal" });
    expect(after(item, more) && after(more, mark) && after(mark, box)).toBe(true);
    expect(mark.className).toMatch(/-ml-1/);
    expect(mark.className).toMatch(/min-h-11|py-2/);
  });

  it("keeps search below \"You're all caught up.\"", () => {
    render(<WhatsNew items={[]} more={0} now={NOW} />);
    const msg = screen.getByText("You’re all caught up.");
    const box = screen.getByRole("searchbox", { name: "Search the portal" });
    expect(msg.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("formats today's time as \"Today, 3:12 PM\" and older dates as \"December 12\"", () => {
    render(<WhatsNew items={[event, post]} more={0} now={NOW} />);
    expect(screen.getByText("Today, 3:12 PM")).toBeTruthy();
    expect(screen.getByText("December 12")).toBeTruthy();
  });

  it("Mark all as seen calls markAllSeen, then shows \"You're all caught up.\" and announces every seen section", async () => {
    markAllSeen.mockResolvedValue({ ok: true });
    const heard: unknown[] = [];
    const on = (e: Event) => heard.push((e as CustomEvent).detail);
    window.addEventListener(SEEN_EVENT, on);
    render(<WhatsNew items={[event, post]} more={2} now={NOW} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark all as seen" }));
    await waitFor(() => expect(screen.getByText("You’re all caught up.")).toBeTruthy());
    expect(markAllSeen).toHaveBeenCalledTimes(1);
    expect(heard).toEqual([{ sections: ["updates", "calendar", "forum", "changes"] }]);
    expect(screen.queryByRole("button", { name: "Mark all as seen" })).toBeNull();
    window.removeEventListener(SEEN_EVENT, on);
  });

  it("applies the badge Mark all as seen returns", async () => {
    const clearAppBadge = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clearAppBadge", { value: clearAppBadge, configurable: true });
    markAllSeen.mockResolvedValue({ ok: true, badge: 0 });
    render(<WhatsNew items={[event, post]} more={0} now={NOW} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark all as seen" }));
    await waitFor(() => expect(clearAppBadge).toHaveBeenCalled());
    Reflect.deleteProperty(navigator, "clearAppBadge");
  });

  it("keeps the items and stays quiet when markAllSeen fails or rejects", async () => {
    const heard: unknown[] = [];
    const on = (e: Event) => heard.push((e as CustomEvent).detail);
    window.addEventListener(SEEN_EVENT, on);
    render(<WhatsNew items={[event]} more={0} now={NOW} />);
    markAllSeen.mockResolvedValueOnce({ ok: false });
    fireEvent.click(screen.getByRole("button", { name: "Mark all as seen" }));
    await waitFor(() => expect(markAllSeen).toHaveBeenCalledTimes(1));
    markAllSeen.mockRejectedValueOnce(new Error("deploy skew"));
    await waitFor(() => expect((screen.getByRole("button", { name: "Mark all as seen" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Mark all as seen" }));
    await waitFor(() => expect(markAllSeen).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((screen.getByRole("button", { name: "Mark all as seen" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByRole("link", { name: "Prayer breakfast" })).toBeTruthy();
    expect(heard).toEqual([]);
    window.removeEventListener(SEEN_EVENT, on);
  });

  describe("Portal changes line", () => {
    const latestChange = { title: "Search the whole portal" };

    it("with no items, shows the Portal line and Mark all, not the caught-up message", () => {
      render(<WhatsNew items={[]} more={0} latestChange={latestChange} now={NOW} />);
      const link = screen.getByRole("link", { name: "Search the whole portal" });
      expect(link.getAttribute("href")).toBe("/portal/changes");
      expect(link.closest("li")?.textContent).toMatch(/^New in the portal/);
      expect(screen.getByRole("button", { name: "Mark all as seen" })).toBeTruthy();
      expect(screen.queryByText("You’re all caught up.")).toBeNull();
    });

    it("puts the Portal line before the items and gives it no timestamp", () => {
      render(<WhatsNew items={[event, post]} more={0} latestChange={latestChange} now={NOW} />);
      const rows = screen.getAllByRole("listitem");
      expect(rows[0].textContent).toContain("Search the whole portal");
      expect(rows[1].textContent).toContain("Prayer breakfast");
      expect(rows[0].querySelector("time")).toBeNull();
    });

    it("clears the Portal line after Mark all and announces the changes section", async () => {
      markAllSeen.mockResolvedValue({ ok: true });
      const heard: unknown[] = [];
      const on = (e: Event) => heard.push((e as CustomEvent).detail);
      window.addEventListener(SEEN_EVENT, on);
      render(<WhatsNew items={[]} more={0} latestChange={latestChange} now={NOW} />);
      fireEvent.click(screen.getByRole("button", { name: "Mark all as seen" }));
      await waitFor(() => expect(screen.getByText("You’re all caught up.")).toBeTruthy());
      expect(screen.queryByRole("link", { name: "Search the whole portal" })).toBeNull();
      expect((heard[0] as { sections: string[] }).sections).toContain("changes");
      window.removeEventListener(SEEN_EVENT, on);
    });

    it("stays caught up with a null latestChange and no items", () => {
      render(<WhatsNew items={[]} more={0} latestChange={null} now={NOW} />);
      expect(screen.getByText("You’re all caught up.")).toBeTruthy();
    });
  });
});
