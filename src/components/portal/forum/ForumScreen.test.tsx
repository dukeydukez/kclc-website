// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRAYER_GUIDANCE } from "@/lib/portal/forum/categories";
import type { ForumListPage } from "@/lib/portal/forum/load";
import type { ThreadListEntry } from "@/lib/portal/forum/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/portal/forum/actions", () => ({ createThread: vi.fn(), editThread: vi.fn() }));

const { ForumScreen } = await import("./ForumScreen");
const { ThreadForm } = await import("./ThreadForm");

const entry = (over: Partial<ThreadListEntry> = {}): ThreadListEntry => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  category: "general",
  categoryLabel: "General",
  categorySlug: "general",
  title: "Parking on Sunday mornings",
  author: "Tamsin Okafor",
  authorId: "11111111-1111-4111-8111-111111111111",
  authorKnown: true,
  authorAvatarUrl: null,
  startedOn: "December 11, 2026",
  lastActivityOn: "December 12, 2026",
  replyCount: 3,
  pinned: false,
  locked: false,
  removed: false,
  removedBy: null,
  ...over,
});

const page = (over: Partial<ForumListPage> = {}): ForumListPage => ({ threads: [entry()], category: null, page: 1, hasMore: false, q: null, ...over });

afterEach(cleanup);

describe("ForumScreen search", () => {
  it("shows the search box with its label and the current query", () => {
    const { container } = render(<ForumScreen basePath="/portal/forum" data={page({ category: "prayer", q: "worship" })} />);
    const box = screen.getByLabelText("Search the forum") as HTMLInputElement;
    expect(box.value).toBe("worship");
    expect(box.placeholder).toBe("Search the forum");
    expect(box.name).toBe("q");
    expect(box.className).toMatch(/min-h-11/);
    const form = box.closest("form")!;
    expect(form.method).toBe("get");
    expect(form.getAttribute("action")).toBe("/portal/forum");
    expect((container.querySelector("input[type=hidden][name=category]") as HTMLInputElement).value).toBe("prayer-and-needs");
    expect(within(form).getByRole("button", { name: "Search" }).className).toMatch(/min-h-11/);
    const heading = screen.getByRole("heading", { name: "Threads matching “worship”" });
    expect(heading.className).not.toMatch(/sr-only/);
    const clear = screen.getByRole("link", { name: "Clear search" });
    expect(clear.getAttribute("href")).toBe("/portal/forum?category=prayer-and-needs");
    expect(clear.className).toMatch(/min-h-11/);
  });

  it("shows a plain sr-only Threads heading and no Clear search without a query", () => {
    render(<ForumScreen basePath="/portal/forum" data={page()} />);
    expect(screen.getByRole("heading", { name: "Threads" }).className).toMatch(/sr-only/);
    expect(screen.queryByRole("link", { name: "Clear search" })).toBeNull();
  });

  it("has no hidden category on All", () => {
    const { container } = render(<ForumScreen basePath="/portal/forum" data={page()} />);
    expect(container.querySelector("input[name=category]")).toBeNull();
  });

  it("shows \"No threads match\" and Clear search when empty", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ threads: [], category: "ideas", q: "zzz" })} />);
    expect(screen.getByText("No threads match “zzz”.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear search" }).getAttribute("href")).toBe("/portal/forum?category=ideas");
  });

  it("category tabs and paging keep the query", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ q: "choir", page: 2, hasMore: true })} />);
    expect(screen.getByRole("link", { name: "Prayer & Needs" }).getAttribute("href")).toBe("/portal/forum?category=prayer-and-needs&q=choir");
    expect(screen.getByRole("link", { name: "Newer threads" }).getAttribute("href")).toBe("/portal/forum?q=choir");
    expect(screen.getByRole("link", { name: "Older threads" }).getAttribute("href")).toBe("/portal/forum?page=3&q=choir");
  });
});

describe("ForumScreen", () => {
  it("shows a former member's thread with a neutral circle", () => {
    const { container } = render(
      <ForumScreen basePath="/portal/forum" data={page({ threads: [entry({ author: "A former member", authorId: null, authorKnown: false })] })} />,
    );
    expect(container.querySelector("li .bg-silver[aria-hidden='true']")).toBeTruthy();
    expect(container.textContent).not.toContain("AM");
  });

  it("shows the author's picture in the thread list", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ threads: [entry({ authorAvatarUrl: "https://x.test/t.webp" })] })} />);
    const pic = screen.getByRole("img", { name: "Tamsin Okafor" });
    expect(pic.getAttribute("width")).toBe("32");
  });

  it("Prayer & Needs list shows the guidance line; General shows none", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ category: "prayer", threads: [] })} />);
    expect(screen.getByText(PRAYER_GUIDANCE)).toBeTruthy();
    cleanup();
    render(<ForumScreen basePath="/portal/forum" data={page({ category: "general" })} />);
    expect(screen.queryByText(PRAYER_GUIDANCE)).toBeNull();
    cleanup();
    render(<ForumScreen basePath="/portal/forum" data={page()} />);
    expect(screen.queryByText(PRAYER_GUIDANCE)).toBeNull();
  });

  it("shows the empty copy when a category has no threads", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ category: "ideas", threads: [] })} />);
    expect(screen.getByText("No threads here yet. Start the first one.")).toBeTruthy();
  });

  it("marks the current category tab and links New thread to that category", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ category: "prayer" })} />);
    const tabs = screen.getByRole("navigation", { name: "Forum categories" });
    expect(within(tabs).getByRole("link", { name: "Prayer & Needs" }).getAttribute("aria-current")).toBe("page");
    expect(within(tabs).getByRole("link", { name: "All" }).getAttribute("aria-current")).toBeNull();
    expect(within(tabs).getByRole("link", { name: "Prayer & Needs" }).getAttribute("href")).toBe("/portal/forum?category=prayer-and-needs");
    expect(screen.getByRole("link", { name: "New thread" }).getAttribute("href")).toBe("/portal/forum/new?category=prayer-and-needs");
  });

  it("states pinned, locked and removed in text, not colour alone", () => {
    render(
      <ForumScreen
        basePath="/portal/forum"
        data={page({ threads: [entry({ pinned: true, locked: true }), entry({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", removed: true, removedBy: "x" })] })}
      />,
    );
    expect(screen.getByText("Pinned")).toBeTruthy();
    expect(screen.getByText("Locked")).toBeTruthy();
    expect(screen.getByText("Removed")).toBeTruthy();
  });

  it("puts the state in the meta line before the category and author, so the title always opens the row", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ threads: [entry({ pinned: true })] })} />);
    const row = screen.getByRole("heading", { level: 3 }).closest("li") as HTMLElement;
    const title = within(row).getByRole("heading", { level: 3 });
    const avatarColumn = row.firstElementChild as HTMLElement;
    // Title is the first thing beside the avatar; the meta line under it opens with "Pinned".
    expect((avatarColumn.nextElementSibling as HTMLElement).firstElementChild).toBe(title);
    const parts = [...row.querySelectorAll("p")[0].querySelectorAll("[data-meta-text]")].map((p) => p.textContent);
    expect(parts[0]).toBe("Pinned");
    expect(parts.slice(1)).toEqual(["General", expect.any(String)]);
  });

  it("links each thread and shows its reply count", () => {
    render(<ForumScreen basePath="/portal/forum" data={page()} />);
    expect(screen.getByRole("link", { name: "Parking on Sunday mornings" }).getAttribute("href")).toBe(
      "/portal/forum/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(screen.getByText(/3 replies/)).toBeTruthy();
  });

  it("pages with Newer and Older links that keep the category", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ category: "help", page: 2, hasMore: true })} />);
    expect(screen.getByRole("link", { name: "Newer threads" }).getAttribute("href")).toBe("/portal/forum?category=help-and-questions");
    expect(screen.getByRole("link", { name: "Older threads" }).getAttribute("href")).toBe("/portal/forum?category=help-and-questions&page=3");
  });

  it("shows the load error and no list", () => {
    render(<ForumScreen basePath="/portal/forum" error="We couldn’t load the forum. Please refresh or try again later." />);
    expect(screen.getByRole("alert").textContent).toMatch(/couldn’t load the forum/);
    expect(screen.queryByRole("navigation", { name: "Forum categories" })).toBeNull();
  });
});

describe("ThreadForm", () => {
  it("Prayer & Needs form shows the guidance line; General shows none", () => {
    render(<ThreadForm basePath="/portal/forum" initial={{ category: "prayer", title: "", body: "" }} />);
    expect(screen.getByText(PRAYER_GUIDANCE)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "general" } });
    expect(screen.queryByText(PRAYER_GUIDANCE)).toBeNull();
  });

  it("starts on General with no guidance line", () => {
    render(<ThreadForm basePath="/portal/forum" initial={{ category: "general", title: "", body: "" }} />);
    expect(screen.queryByText(PRAYER_GUIDANCE)).toBeNull();
    expect(screen.getByRole("button", { name: "Post thread" })).toBeTruthy();
  });

  it("list meta is two short lines: category and author, then replies and last activity", () => {
    render(<ForumScreen basePath="/portal/forum" data={page()} />);
    const heading = screen.getByRole("heading", { level: 3 });
    const first = heading.nextElementSibling as HTMLElement;
    const second = first.nextElementSibling as HTMLElement;
    // Each part opens with an aria-hidden dot that MetaLine clips at a line start; the part's own text sits beside it.
    const parts = (el: HTMLElement) => [...el.querySelectorAll("[data-meta-part]")] as HTMLElement[];
    const text = (el: HTMLElement) => parts(el).map((p) => p.querySelector("[data-meta-text]")?.textContent);
    expect(text(first)).toEqual([expect.stringMatching(/^[^·]+$/), expect.stringMatching(/^[^·]+$/)]);
    expect(text(second)).toEqual([expect.stringMatching(/^\d+ repl(y|ies)$/), expect.stringMatching(/^Last activity \w+ \d+, \d{4}$/)]);
    for (const p of [...parts(first), ...parts(second)]) {
      expect(p.className).toMatch(/\bwhitespace-nowrap\b/);
      const dot = p.firstElementChild as HTMLElement;
      expect(dot.getAttribute("aria-hidden")).toBe("true");
      // Marked so the overflow guard reads its line-start clip as decoration.
      expect(dot.hasAttribute("data-clip-ok")).toBe(true);
      expect(dot.textContent).toBe("·");
    }
    expect(document.body.textContent).not.toMatch(/Started/);
  });

  it.each([
    [0, "0 replies"],
    [1, "1 reply"],
    [2, "2 replies"],
  ])("a thread with %i replies reads \"%s\"", (replyCount, label) => {
    render(<ForumScreen basePath="/portal/forum" data={page({ threads: [entry({ replyCount })] })} />);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it("inside one category, line 1 is just the author", () => {
    render(<ForumScreen basePath="/portal/forum" data={page({ category: "help" })} />);
    const first = screen.getAllByRole("heading", { level: 3 })[0].nextElementSibling as HTMLElement;
    const parts = [...first.querySelectorAll("[data-meta-part]")];
    expect(parts).toHaveLength(1);
    // The only dot is the hidden, clipped one in front of the first part; the text itself never starts with one.
    expect(parts[0].querySelector("[data-meta-text]")?.textContent?.startsWith("·")).toBe(false);
  });
});

describe("ForumScreen drafts link", () => {
  const empty: ForumListPage = { threads: [], category: null, page: 1, hasMore: false, q: null };
  const HREF = "/portal/forum/drafts/55555555-5555-4555-8555-555555555555";

  it("shows Drafts waiting (1) linking to the draft", () => {
    render(<ForumScreen basePath="/portal/forum" data={empty} draftsWaiting={{ count: 1, href: HREF }} />);
    expect(screen.getByRole("link", { name: "Drafts waiting (1)" }).getAttribute("href")).toBe(HREF);
  });

  it("shows no drafts link without one", () => {
    render(<ForumScreen basePath="/portal/forum" data={empty} />);
    expect(screen.queryByRole("link", { name: /Drafts waiting/ })).toBeNull();
  });
});
