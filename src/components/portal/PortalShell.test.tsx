// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/portal";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/lib/portal/auth/actions", () => ({ signOut: vi.fn() }));
const NONE = { admin: false, plans: false, unread: { updates: false, calendar: false, forum: false, changes: false }, me: null, viewAs: null, viewEnded: null };
const shellAccess = vi.fn(async () => NONE);
vi.mock("@/lib/portal/shell/actions", () => ({ shellAccess: () => shellAccess() }));
const reloadPage = vi.fn();
vi.mock("./view-as/reload", () => ({ reloadPage: () => reloadPage() }));
const useOnlinePresence = vi.fn((_opts: unknown): ReadonlySet<string> | null => null);
vi.mock("@/lib/portal/online/useOnlinePresence", () => ({
  useOnlinePresence: (opts: unknown) => useOnlinePresence(opts),
}));

const { PortalShell } = await import("./PortalShell");
const registerWorker = vi.fn((_props: { enabled: boolean }) => null);
vi.mock("./push/RegisterWorker", () => ({ RegisterWorker: (props: { enabled: boolean }) => registerWorker(props) }));
vi.mock("./push/BadgeSync", () => ({ BadgeSync: () => null }));
vi.mock("./push/PushDeviceCheck", () => ({ PushDeviceCheck: () => null }));
const { PortalFrame } = await import("./PortalFrame");
const { SEEN_EVENT } = await import("@/lib/portal/seen/events");
const { ONLINE_PREF_EVENT } = await import("@/lib/portal/online/presence");
const { useOnline } = await import("./online/OnlineContext");
const FORUM_UNREAD = { updates: false, calendar: false, forum: true, changes: false };

afterEach(() => {
  cleanup();
  // Reset here, not at the end of a test, so one failure can't leak a value into the next.
  useOnlinePresence.mockReset();
  useOnlinePresence.mockReturnValue(null);
});

const navs = () => screen.getAllByRole("navigation", { name: "Portal" });

describe("PortalShell", () => {
  describe("below lg, a focused control clears the tab bar by 16px", () => {
    const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 390, width: 390, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    const setup = (field: [number, number], wide = false) => {
      window.matchMedia = vi.fn((q: string) => ({ matches: !wide && q.includes("64rem"), media: q })) as unknown as typeof window.matchMedia;
      const scrollBy = vi.fn();
      window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
      render(<PortalShell isAdmin={false}><textarea aria-label="Message" /></PortalShell>);
      const bar = document.querySelector("nav[aria-label='Portal'].fixed") as HTMLElement;
      bar.getBoundingClientRect = () => rect(787, 844);
      (document.querySelector("header") as HTMLElement).getBoundingClientRect = () => rect(0, 68);
      const box = screen.getByLabelText("Message");
      box.getBoundingClientRect = () => rect(...field);
      fireEvent.focusIn(box);
      return scrollBy;
    };

    it("scrolls a box that sits in the 16px band just far enough to clear it", () => {
      expect(setup([572, 782])).toHaveBeenCalledWith({ top: 11 });
    });

    it("leaves a box that already clears the bar alone", () => {
      expect(setup([500, 771])).not.toHaveBeenCalled();
    });

    it("never scrolls a tall box's top under the header", () => {
      expect(setup([90, 800])).toHaveBeenCalledWith({ top: 6 });
    });

    it("does nothing at lg and up, where there is no tab bar", () => {
      expect(setup([572, 782], true)).not.toHaveBeenCalled();
    });
  });

  it("marks the sticky mobile header, so page code can measure it", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    expect(document.querySelector("header")?.hasAttribute("data-portal-header")).toBe(true);
  });

  it("Skip to content shows a gold focus ring, since it sits on navy", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(skip.className).toMatch(/\bfocus-visible:outline-2\b/);
    expect(skip.className).toMatch(/\bfocus-visible:outline-offset-2\b/);
    expect(skip.className).toMatch(/\bfocus-visible:outline-gold\b/);
  });

  it("never wires Sign out to the server on a fixture preview", () => {
    pathname = "/portal/preview/forum";
    try {
      render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
      const out = screen.getByRole("button", { name: "Sign out" });
      expect(out.getAttribute("type")).toBe("button");
      expect(out.closest("form")).toBeNull();
    } finally {
      pathname = "/portal";
    }
  });

  it("signs out through its form on real pages", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const out = screen.getByRole("button", { name: "Sign out" });
    expect(out.getAttribute("type")).toBe("submit");
    expect(out.closest("form")).not.toBeNull();
  });

  it("lists every staff section in the sidebar, and no Plans or Admin for plain staff", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const [sidebar] = navs();
    const labels = within(sidebar).getAllByRole("link").map((a) => a.textContent);
    expect(labels).toEqual(["Home", "Updates", "Calendar", "Files", "Forum", "Directory", "What’s new"]);
  });

  it("keeps four tabs in the mobile bar and the rest under More", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const [, mobile] = navs();
    expect(within(mobile).getAllByRole("link").map((a) => a.textContent)).toEqual(["Home", "Updates", "Calendar", "Files"]);
    const more = within(mobile).getByRole("button", { name: "More" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const sheet = screen.getByRole("region", { name: "More sections" });
    const sectionLinks = within(sheet).getAllByRole("link").filter((a) => !/^Kingsway on /.test(a.getAttribute("aria-label") ?? ""));
    expect(sectionLinks.map((a) => a.textContent)).toEqual(["Forum", "Plans", "Directory", "Admin", "What’s new"]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "More sections" })).toBeNull();
  });

  it("shows Follow Kingsway in the sidebar above Sign out, and in the More sheet once opened", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const sidebar = document.querySelector("aside") as HTMLElement;
    expect(within(sidebar).getByText("Follow Kingsway")).toBeTruthy();
    expect(within(sidebar).getAllByRole("link", { name: /^Kingsway on / })).toHaveLength(3);
    const follow = within(sidebar).getByText("Follow Kingsway");
    const signOut = within(sidebar).getByRole("button", { name: /sign out/i });
    expect(follow.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("region", { name: "More sections" })).toBeNull();
    fireEvent.click(within(navs()[1]).getByRole("button", { name: "More" }));
    const sheet = screen.getByRole("region", { name: "More sections" });
    expect(within(sheet).getByText("Follow Kingsway")).toBeTruthy();
    expect(within(sheet).getAllByRole("link", { name: /^Kingsway on / })).toHaveLength(3);
  });

  it("pins the brand and the account row, and scrolls only the middle (nav and Follow Kingsway) on short windows", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const aside = document.querySelector("aside") as HTMLElement;
    expect(aside.className.split(" ")).not.toContain("overflow-y-auto");
    const [brand, middle, account] = [...aside.children] as HTMLElement[];
    expect(aside.children).toHaveLength(3);
    expect(brand.className.split(" ")).toContain("flex-none");
    expect(account.className.split(" ")).toContain("flex-none");
    expect(middle.className.split(" ")).toEqual(expect.arrayContaining(["min-h-0", "flex-1", "overflow-y-auto"]));
    expect(within(middle).getByRole("navigation", { name: "Portal" })).toBeTruthy();
    expect(within(middle).getByText("Follow Kingsway")).toBeTruthy();
    expect(within(account).getByRole("link", { name: "My account" })).toBeTruthy();
    expect(within(account).getByRole("button", { name: /sign out/i })).toBeTruthy();
    // The scroll box clips at its padding edge; px-5 and py-4 keep a 4px outline inside it.
    expect(middle.className.split(" ")).toEqual(expect.arrayContaining(["-mx-5", "px-5"]));
  });

  it("fades the bottom of the scrolling middle only while there's more below, and hides it at the end", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const middle = document.querySelector("aside > div.overflow-y-auto") as HTMLElement;
    const fade = middle.querySelector("[data-scroll-fade]") as HTMLElement;
    expect(fade.getAttribute("aria-hidden")).toBe("true");
    expect(fade.className).toMatch(/\bsticky\b/);
    // Sticky insets count from inside the box's 16px bottom padding (py-4); -bottom-4 puts the
    // fade on the visible edge, where bottom-0 left 16px of sharp text under it (1440x600 capture).
    expect(fade.className).toMatch(/(^|\s)-bottom-4(\s|$)/);
    expect(fade.className).toMatch(/\bh-6\b/);
    expect(fade.className).toMatch(/\btransition-opacity\b/);
    expect(fade.className).not.toMatch(/\btransition-all\b/);
    // jsdom has no layout: nothing overflows, so no fade.
    expect(fade.className).toMatch(/\bopacity-0\b/);
    const dims = (scrollTop: number) => {
      Object.defineProperty(middle, "scrollHeight", { configurable: true, value: 509 });
      Object.defineProperty(middle, "clientHeight", { configurable: true, value: 414 });
      middle.scrollTop = scrollTop;
      fireEvent.scroll(middle);
    };
    act(() => dims(0));
    expect(fade.className).toMatch(/\bopacity-100\b/);
    act(() => dims(95));
    expect(fade.className).toMatch(/\bopacity-0\b/);
  });

  it("lights the fold with a rule while there's more below, so the cue shows even with nothing passing under the fade", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const middle = document.querySelector("aside > div.overflow-y-auto") as HTMLElement;
    const fade = middle.querySelector("[data-scroll-fade]") as HTMLElement;
    // Inside the fade, so it shares the fade's opacity: shown while there's more below, gone at the end.
    const cue = fade.querySelector("[data-fold-cue]") as HTMLElement;
    expect(cue).toBeTruthy();
    expect(cue.className.split(" ")).toEqual(expect.arrayContaining(["absolute", "bottom-0", "h-px", "bg-white/25"]));
    expect(cue.className).not.toMatch(/\btransition/);
  });

  it("re-checks the fade when the scrolling content changes size, not just the box", () => {
    const observed: Element[] = [];
    const Original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      observe(el: Element) { observed.push(el); }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
      const middle = document.querySelector("aside > div.overflow-y-auto") as HTMLElement;
      // One inner wrapper holds everything that scrolls, so watching it catches any content change.
      const content = middle.querySelector(":scope > [data-scroll-content]") as HTMLElement;
      expect(content).toBeTruthy();
      expect(within(content).getByRole("navigation", { name: "Portal" })).toBeTruthy();
      expect(within(content).getByText("Follow Kingsway")).toBeTruthy();
      expect(observed).toEqual([middle, content]);
    } finally {
      globalThis.ResizeObserver = Original;
    }
  });

  it("opening More toggles aria-expanded and moves focus to the first sheet item", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const more = within(navs()[1]).getByRole("button", { name: "More" });
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const sheet = screen.getByRole("region", { name: "More sections" });
    expect(more.getAttribute("aria-controls")).toBe(sheet.id);
    expect(document.activeElement).toBe(within(sheet).getByRole("link", { name: "Forum" }));
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the More sheet when the path changes, and keeps it closed after going Back", () => {
    pathname = "/portal";
    const shell = <PortalShell isAdmin plans><p>body</p></PortalShell>;
    const { rerender } = render(shell);
    const more = within(navs()[1]).getByRole("button", { name: "More" });
    fireEvent.click(more);
    expect(screen.getByRole("region", { name: "More sections" })).toBeTruthy();
    pathname = "/portal/forum";
    rerender(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    expect(screen.queryByRole("region", { name: "More sections" })).toBeNull();
    pathname = "/portal";
    rerender(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    expect(screen.queryByRole("region", { name: "More sections" })).toBeNull();
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).not.toBe(within(navs()[1]).queryByRole("link", { name: "Forum" }));
  });

  it("places the sheet after the More button, so Tab runs forward into it", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const more = within(navs()[1]).getByRole("button", { name: "More" });
    fireEvent.click(more);
    const first = within(screen.getByRole("region", { name: "More sections" })).getByRole("link", { name: "Forum" });
    expect(more.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("Escape from inside the sheet returns focus to the More button", () => {
    render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const more = within(navs()[1]).getByRole("button", { name: "More" });
    fireEvent.click(more);
    const directory = within(screen.getByRole("region", { name: "More sections" })).getByRole("link", { name: "Directory" });
    directory.focus();
    fireEvent.keyDown(directory, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "More sections" })).toBeNull();
    expect(document.activeElement).toBe(more);
    expect(more.getAttribute("aria-expanded")).toBe("false");
  });

  it("choosing an item or tapping the backdrop returns focus to the More button", () => {
    const { container } = render(<PortalShell isAdmin plans><p>body</p></PortalShell>);
    const more = within(navs()[1]).getByRole("button", { name: "More" });
    fireEvent.click(more);
    fireEvent.click(within(screen.getByRole("region", { name: "More sections" })).getByRole("link", { name: "Plans" }));
    expect(screen.queryByRole("region", { name: "More sections" })).toBeNull();
    expect(document.activeElement).toBe(more);
    fireEvent.click(more);
    const backdrop = container.querySelector("[data-more-backdrop]");
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop as Element);
    expect(screen.queryByRole("region", { name: "More sections" })).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it("marks More as the current tab when a section under it is open", () => {
    pathname = "/portal/forum/abc";
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const [sidebar, mobile] = navs();
    expect(within(sidebar).getByRole("link", { name: "Forum" }).getAttribute("aria-current")).toBe("page");
    expect(within(mobile).getByRole("button", { name: "More" }).getAttribute("data-current")).toBe("true");
    pathname = "/portal";
  });

  it("adds the Admin tab for admins", () => {
    render(<PortalShell isAdmin><p>body</p></PortalShell>);
    const [sidebar] = navs();
    expect(within(sidebar).getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/portal/admin");
  });

  it("marks the current section with aria-current in both navs", () => {
    pathname = "/portal/calendar/new";
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    for (const nav of navs()) {
      expect(within(nav).getByRole("link", { name: "Calendar" }).getAttribute("aria-current")).toBe("page");
      expect(within(nav).getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBeNull();
    }
  });

  it("keeps the mobile header to an Account link; Sign out lives in the sidebar and on Account", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "Account" }).getAttribute("href")).toBe("/portal/account");
    expect(within(header).queryByRole("button", { name: "Sign out" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Sign out" })).toHaveLength(1);
  });

  it("is the page's one main landmark, and the skip link lands on it", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(mains[0].id).toBe("portal-content");
    expect(within(mains[0]).getByText("body")).toBeTruthy();
  });

  it("offers a skip link to the content", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#portal-content");
  });
});


describe("PortalShell unread dots", () => {
  it("shows a dot and \"Forum, new items\" when forum is unread", () => {
    render(<PortalShell isAdmin={false} unread={FORUM_UNREAD}><p>body</p></PortalShell>);
    const links = screen.getAllByRole("link", { name: /^Forum\s*, new items$/ });
    expect(links.length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Updates" }).length).toBeGreaterThan(0);
    expect(document.querySelectorAll("[data-unread-dot]").length).toBeGreaterThan(0);
    for (const dot of document.querySelectorAll("[data-unread-dot]")) {
      expect(dot.className).not.toMatch(/animate|transition/);
      // Gold on navy (sidebar), gold-deep on white (tab bar, More, More sheet): gold on white is 1.86:1.
      const onWhite = dot.className.includes("ring-white");
      expect(dot.className).toMatch(onWhite ? /\bbg-gold-deep\b/ : /\bbg-gold\b(?!-)/);
    }
    const dots = [...document.querySelectorAll("[data-unread-dot]")];
    expect(dots.some((d) => d.className.includes("ring-white"))).toBe(true);
    expect(dots.some((d) => d.className.includes("ring-navy"))).toBe(true);
  });

  it("matches the sidebar dot's ring to the active row's fill", () => {
    render(<PortalShell isAdmin={false} unread={{ updates: false, calendar: false, forum: true, changes: false }} currentPath="/portal/forum"><p>body</p></PortalShell>);
    const side = document.querySelector("aside") as HTMLElement;
    const dot = side.querySelector("[data-unread-dot]") as HTMLElement;
    expect(dot.className).toContain("color-mix");
    expect(dot.className).toMatch(/\bbg-gold\b(?!-)/);
  });

  it("shows no dot when nothing is unread", () => {
    render(<PortalShell isAdmin={false} unread={NONE.unread}><p>body</p></PortalShell>);
    expect(document.querySelectorAll("[data-unread-dot]")).toHaveLength(0);
    expect(screen.queryByText(/new items/)).toBeNull();
  });

  it("puts a dot on More when only Forum is unread on mobile", () => {
    render(<PortalShell isAdmin={false} unread={FORUM_UNREAD}><p>body</p></PortalShell>);
    const bar = document.querySelector("nav[aria-label='Portal'].fixed") as HTMLElement;
    const more = within(bar).getByRole("button", { name: /^More\s*, new items$/ });
    expect(more.querySelector("[data-unread-dot]")).not.toBeNull();
  });

  it("shows one dot on the sidebar What\u2019s new link when changes is unread", () => {
    render(<PortalShell isAdmin={false} unread={{ ...NONE.unread, changes: true }}><p>body</p></PortalShell>);
    const side = document.querySelector("aside") as HTMLElement;
    const link = within(side).getByRole("link", { name: /^What\u2019s new\s*, new items$/ });
    expect(link.querySelectorAll("[data-unread-dot]")).toHaveLength(1);
  });

  it("puts a dot on More and a gold-deep dot on What\u2019s new in the More sheet when changes is unread", () => {
    render(<PortalShell isAdmin={false} unread={{ ...NONE.unread, changes: true }}><p>body</p></PortalShell>);
    const bar = document.querySelector("nav[aria-label='Portal'].fixed") as HTMLElement;
    const more = within(bar).getByRole("button", { name: /^More\s*, new items$/ });
    expect(more.querySelector("[data-unread-dot]")).not.toBeNull();
    fireEvent.click(more);
    const link = within(bar).getByRole("link", { name: /^What\u2019s new\s*, new items$/ });
    expect(link.querySelector("[data-unread-dot]")?.className).toMatch(/\bbg-gold-deep\b/);
  });

  it("leaves More plain when the unread section is a tab, not under More", () => {
    render(<PortalShell isAdmin={false} unread={{ updates: true, calendar: false, forum: false, changes: false }}><p>body</p></PortalShell>);
    const bar = document.querySelector("nav[aria-label='Portal'].fixed") as HTMLElement;
    expect(within(bar).getByRole("button", { name: "More" })).toBeTruthy();
  });
});

describe("PortalFrame worker registration", () => {
  afterEach(() => registerWorker.mockClear());

  it("mounts RegisterWorker in the shell when push is enabled", () => {
    pathname = "/portal";
    render(<PortalFrame viewer={NONE} pushEnabled><p>body</p></PortalFrame>);
    expect(registerWorker).toHaveBeenCalledWith({ enabled: true });
  });

  it("mounts it on the dev preview, which renders bare", () => {
    pathname = "/portal/preview";
    render(<PortalFrame viewer={NONE} pushEnabled><p>body</p></PortalFrame>);
    expect(registerWorker).toHaveBeenCalledWith({ enabled: true });
  });

  it("does not mount it on other bare screens", () => {
    pathname = "/portal/pending";
    render(<PortalFrame viewer={NONE} pushEnabled><p>body</p></PortalFrame>);
    expect(registerWorker).not.toHaveBeenCalled();
    pathname = "/portal";
  });

  it("with push off, mounts it only to remove an installed worker, never to register", () => {
    pathname = "/portal";
    render(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>);
    expect(registerWorker).toHaveBeenCalledWith({ enabled: false });
    expect(registerWorker).not.toHaveBeenCalledWith({ enabled: true });
  });
});

describe("PortalFrame", () => {
  it("wraps signed-in screens in the shell", () => {
    pathname = "/portal";
    render(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>);
    expect(navs()).toHaveLength(2);
  });

  it("shares Online now below the shell for the viewer, seen only with admin access", () => {
    pathname = "/portal";
    useOnlinePresence.mockClear();
    useOnlinePresence.mockReturnValue(new Set(["a", "b"]));
    const Count = () => <p>online {useOnline()?.size ?? "hidden"}</p>;
    const me = { id: "u1", showOnline: true };
    render(<PortalFrame viewer={{ ...NONE, admin: true, me }}><Count /></PortalFrame>);
    expect(useOnlinePresence).toHaveBeenLastCalledWith({ me, canSee: true });
    expect(screen.getByText("online 2")).toBeTruthy();
  });

  it("never joins Online now on bare screens", () => {
    pathname = "/portal/pending";
    useOnlinePresence.mockClear();
    render(<PortalFrame viewer={{ ...NONE, me: { id: "u1", showOnline: true } }}><p>body</p></PortalFrame>);
    expect(useOnlinePresence).not.toHaveBeenCalled();
  });

  it("leaves the sign-in page bare", () => {
    pathname = "/portal/sign-in";
    render(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>);
    expect(screen.queryAllByRole("navigation")).toHaveLength(0);
    expect(screen.getByText("body")).toBeTruthy();
  });

  it("re-checks admin access after a client navigation, since the layout isn't re-rendered", async () => {
    pathname = "/portal";
    shellAccess.mockReset();
    shellAccess.mockResolvedValue(NONE);
    const view = render(<PortalFrame viewer={{ ...NONE, admin: true }}><p>body</p></PortalFrame>);
    expect(shellAccess).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(1);

    pathname = "/portal/calendar";
    await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, admin: true }}><p>body</p></PortalFrame>));
    await waitFor(() => expect(screen.queryAllByRole("link", { name: "Admin" })).toHaveLength(0));
    expect(shellAccess).toHaveBeenCalledTimes(1);
  });

  it("shows the Admin tab once access is granted mid-session", async () => {
    pathname = "/portal";
    shellAccess.mockReset();
    shellAccess.mockResolvedValue({ ...NONE, admin: true });
    const view = render(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>);
    pathname = "/portal/files";
    await act(async () => view.rerender(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>));
    await waitFor(() => expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(1));
  });

  it("shows the Plans tab once the server says the viewer leads a ministry", async () => {
    pathname = "/portal";
    shellAccess.mockReset();
    shellAccess.mockResolvedValue({ ...NONE, plans: true });
    const view = render(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>);
    expect(screen.queryAllByRole("link", { name: "Plans" })).toHaveLength(0);
    pathname = "/portal/files";
    await act(async () => view.rerender(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>));
    await waitFor(() => expect(screen.getAllByRole("link", { name: "Plans" })).toHaveLength(1));
  });

  it("fails closed: a failed access check hides the Admin tab and reloads the page", async () => {
    pathname = "/portal";
    shellAccess.mockReset();
    shellAccess.mockRejectedValue(new Error("network"));
    const view = render(<PortalFrame viewer={{ ...NONE, admin: true }}><p>body</p></PortalFrame>);
    expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(1);
    pathname = "/portal/updates";
    await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, admin: true }}><p>body</p></PortalFrame>));
    await waitFor(() => expect(screen.queryAllByRole("link", { name: "Admin" })).toHaveLength(0));
    // Refused because a view may have started in another tab: only a full load picks that up.
    expect(reloadPage).toHaveBeenCalled();
  });

  describe("the Show me as online switch", () => {
    const ME_ON = { id: "u1", showOnline: true };
    const flip = (showOnline: boolean) =>
      act(() => {
        window.dispatchEvent(new CustomEvent(ONLINE_PREF_EVENT, { detail: { showOnline } }));
      });
    const lastMe = () => (useOnlinePresence.mock.lastCall?.[0] as { me: unknown }).me;
    const deferred = <T,>() => {
      let resolve!: (v: T) => void;
      const promise = new Promise<T>((r) => (resolve = r));
      return { promise, resolve };
    };

    it("passes a flipped switch straight to Online now", () => {
      pathname = "/portal";
      render(<PortalFrame viewer={{ ...NONE, me: ME_ON }}><p>body</p></PortalFrame>);
      flip(false);
      expect(lastMe()).toEqual({ id: "u1", showOnline: false });
    });

    it("a refresh that started before the switch was turned off can't turn it back on", async () => {
      pathname = "/portal";
      shellAccess.mockReset();
      const slow = deferred<typeof NONE | { admin: boolean; plans: boolean; unread: typeof NONE.unread; me: typeof ME_ON }>();
      shellAccess.mockReturnValue(slow.promise as Promise<typeof NONE>);
      const view = render(<PortalFrame viewer={{ ...NONE, me: ME_ON }}><p>body</p></PortalFrame>);
      pathname = "/portal/files";
      await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, me: ME_ON }}><p>body</p></PortalFrame>));
      expect(shellAccess).toHaveBeenCalledTimes(1);
      flip(false);
      await act(async () => slow.resolve({ ...NONE, admin: true, me: ME_ON }));
      expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(1);
      expect(lastMe()).toEqual({ id: "u1", showOnline: false });
    });

    it("a refresh that started after the switch takes the server's value", async () => {
      pathname = "/portal";
      shellAccess.mockReset();
      shellAccess.mockResolvedValue({ ...NONE, me: ME_ON } as unknown as typeof NONE);
      const view = render(<PortalFrame viewer={{ ...NONE, me: ME_ON }}><p>body</p></PortalFrame>);
      flip(false);
      pathname = "/portal/files";
      await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, me: ME_ON }}><p>body</p></PortalFrame>));
      await waitFor(() => expect(lastMe()).toEqual(ME_ON));
    });
  });

  describe("unread dots", () => {
    const seen = (sections: string[]) => window.dispatchEvent(new CustomEvent(SEEN_EVENT, { detail: { sections } }));
    const dotted = () => screen.queryAllByText(/new items/).length;
    const deferred = <T,>() => {
      let resolve!: (v: T) => void;
      const promise = new Promise<T>((r) => (resolve = r));
      return { promise, resolve };
    };

    it("clears the forum dot when portal:seen arrives", () => {
      pathname = "/portal/forum";
      render(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>);
      expect(dotted()).toBeGreaterThan(0);
      act(() => seen(["forum"]));
      expect(dotted()).toBe(0);
    });

    it("only clears the sections named in the event", () => {
      pathname = "/portal/forum";
      render(<PortalFrame viewer={{ ...NONE, unread: { updates: true, calendar: false, forum: true, changes: false } }}><p>body</p></PortalFrame>);
      act(() => seen(["forum"]));
      expect(screen.getAllByRole("link", { name: /^Updates\s*, new items$/ }).length).toBeGreaterThan(0);
      expect(screen.queryAllByRole("link", { name: /^Forum\s*, new items$/ })).toHaveLength(0);
    });

    it("keeps the dot cleared when a refresh that started before the event resolves after it", async () => {
      pathname = "/portal";
      shellAccess.mockReset();
      const slow = deferred<typeof NONE>();
      shellAccess.mockReturnValue(slow.promise);
      const view = render(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>);
      pathname = "/portal/forum";
      await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>));
      expect(shellAccess).toHaveBeenCalledTimes(1);
      act(() => seen(["forum"]));
      expect(dotted()).toBe(0);
      await act(async () => slow.resolve({ ...NONE, unread: FORUM_UNREAD }));
      expect(dotted()).toBe(0);
    });

    it("still takes the stale refresh's other fields, such as Admin", async () => {
      pathname = "/portal";
      shellAccess.mockReset();
      const slow = deferred<typeof NONE>();
      shellAccess.mockReturnValue(slow.promise);
      const view = render(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>);
      pathname = "/portal/forum";
      await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>));
      act(() => seen(["forum"]));
      await act(async () => slow.resolve({ admin: true, plans: false, unread: FORUM_UNREAD, me: null, viewAs: null, viewEnded: null }));
      expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(1);
      expect(dotted()).toBe(0);
    });

    it("lets a later navigation's fresh read light the dot again for genuinely new content", async () => {
      pathname = "/portal";
      shellAccess.mockReset();
      shellAccess.mockResolvedValue(NONE);
      const view = render(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>);
      pathname = "/portal/forum";
      await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>));
      act(() => seen(["forum"]));
      expect(dotted()).toBe(0);
      shellAccess.mockResolvedValue({ ...NONE, unread: FORUM_UNREAD });
      pathname = "/portal/files";
      await act(async () => view.rerender(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>));
      await waitFor(() => expect(dotted()).toBeGreaterThan(0));
    });

    it("resets to the layout's unread flags when they change", () => {
      pathname = "/portal";
      const view = render(<PortalFrame viewer={NONE}><p>body</p></PortalFrame>);
      expect(dotted()).toBe(0);
      view.rerender(<PortalFrame viewer={{ ...NONE, unread: FORUM_UNREAD }}><p>body</p></PortalFrame>);
      expect(dotted()).toBeGreaterThan(0);
    });
  });
});
