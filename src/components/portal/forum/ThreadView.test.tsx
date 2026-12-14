// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ThreadDetail } from "@/lib/portal/forum/load";
import { summarize } from "@/lib/portal/forum/reactions";
import type { ReplyEntry, ThreadEntry } from "@/lib/portal/forum/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/portal/forum/actions", () => ({
  createReply: vi.fn(),
  editReply: vi.fn(),
  editThread: vi.fn(),
  createThread: vi.fn(),
  moderateThread: vi.fn(),
  removeReply: vi.fn(),
  restoreReply: vi.fn(),
  setReaction: vi.fn(),
}));
vi.mock("@/lib/portal/forum/attachments", () => ({
  beginForumAttachment: vi.fn(),
  finishForumAttachment: vi.fn(),
  abandonForumAttachment: vi.fn(),
  forumAttachmentUrl: vi.fn(),
}));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: vi.fn() }));

const { ThreadView } = await import("./ThreadView");

const AUTHOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";

const thread = (over: Partial<ThreadEntry> = {}): ThreadEntry => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  category: "general",
  categoryLabel: "General",
  categorySlug: "general",
  title: "Parking on Sunday mornings",
  author: "Tamsin Okafor",
  authorId: AUTHOR,
  authorKnown: true,
  authorAvatarUrl: null,
  lastActivityOn: "December 12, 2026",
  pinned: false,
  locked: false,
  removed: false,
  removedBy: null,
  html: "<p>Where should the worship team park?</p>",
  source: null,
  postedOn: "December 11, 2026",
  edited: false,
  attachments: [],
  canEdit: false,
  canAttach: false,
  canRemove: false,
  canModerate: false,
  canReply: true,
  ...over,
});

const reply = (over: Partial<ReplyEntry> = {}): ReplyEntry => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  threadId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  html: "<p>The side lot is open from 8.</p>",
  source: null,
  author: "Desmond Achebe",
  authorId: OTHER,
  authorKnown: true,
  authorAvatarUrl: null,
  postedOn: "December 12, 2026",
  edited: false,
  removed: false,
  removedBy: null,
  attachments: [],
  canEdit: false,
  canAttach: false,
  canRemove: false,
  canRestore: false,
  ...over,
});

const view = (t: ThreadEntry, replies: ReplyEntry[] = []) => {
  const data: ThreadDetail = { thread: t, replies };
  return render(<ThreadView data={data} basePath="/portal/forum" />);
};

const threadActions = () => screen.getByRole("group", { name: "Thread actions" });

afterEach(cleanup);

describe("ThreadView", () => {
  it("shows a former member as a neutral circle, never their label's initials", () => {
    const { container } = view(thread(), [reply({ author: "A former member", authorId: null, authorKnown: false })]);
    const article = screen.getByRole("article", { name: "Reply from A former member" });
    expect(article.textContent).not.toContain("AM");
    expect(article.querySelector(".bg-silver[aria-hidden='true']")).toBeTruthy();
    expect(container.textContent).toContain("A former member");
  });

  it("shows each author's picture by their name, or their initials", () => {
    const { container } = view(thread(), [reply({ authorAvatarUrl: "https://x.test/d.webp" })]);
    const pic = screen.getByRole("img", { name: "Desmond Achebe" });
    expect(pic.getAttribute("src")).toBe("https://x.test/d.webp");
    expect(pic.getAttribute("width")).toBe("40");
    const initials = [...container.querySelectorAll("[aria-hidden='true']")].find((el) => el.textContent === "TO");
    expect(initials).toBeTruthy();
  });

  it("says when a thread has more replies than it shows", () => {
    render(<ThreadView data={{ thread: thread(), replies: [reply()], moreReplies: true }} basePath="/portal/forum" />);
    expect(screen.getByText("Showing the first 500 replies.")).toBeTruthy();
    cleanup();
    view(thread(), [reply()]);
    expect(screen.queryByText("Showing the first 500 replies.")).toBeNull();
  });

  it("a reply author can't attach files once the thread is locked, matching the storage rule", () => {
    view(thread({ locked: true, canReply: false }), [reply({ canEdit: true, canAttach: true })]);
    expect(screen.queryByText("Attach a file")).toBeNull();
  });

  it("a reply author attaches files while the thread is open", () => {
    view(thread(), [reply({ canEdit: true, canAttach: true })]);
    expect(screen.getAllByText("Attach a file")).toHaveLength(1);
  });

  it("locked thread hides the reply box for staff and shows \"This thread is locked.\"", () => {
    view(thread({ locked: true, canReply: false }));
    expect(screen.getByText("This thread is locked.")).toBeTruthy();
    expect(screen.queryByLabelText("Your reply")).toBeNull();
  });

  it("admin still sees the reply box on a locked thread", () => {
    view(thread({ locked: true, canReply: true, canModerate: true, canRemove: true }));
    expect(screen.getByText("This thread is locked.")).toBeTruthy();
    expect(screen.getByLabelText("Your reply")).toBeTruthy();
  });

  it("an open thread shows the reply box and no locked banner", () => {
    view(thread());
    expect(screen.getByLabelText("Your reply")).toBeTruthy();
    expect(screen.queryByText("This thread is locked.")).toBeNull();
  });

  it("admin sees Pin, Lock and Remove", () => {
    view(thread({ canModerate: true, canRemove: true }));
    const names = within(threadActions()).getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["Pin", "Lock", "Remove"]);
  });

  it("admin sees Unpin and Unlock on a pinned, locked thread", () => {
    view(thread({ pinned: true, locked: true, canModerate: true, canRemove: true, canReply: true }));
    const names = within(threadActions()).getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["Unpin", "Unlock", "Remove"]);
  });

  it("staff sees only Edit and Remove on their own posts", () => {
    view(thread({ canEdit: true, canRemove: true }), [reply({ authorId: AUTHOR, canEdit: true, canRemove: true }), reply({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" })]);
    expect(within(threadActions()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Edit", "Remove"]);
    const groups = screen.getAllByRole("group", { name: /^Actions for/ });
    expect(groups).toHaveLength(1);
    expect(within(groups[0]).getAllByRole("button").map((b) => b.textContent)).toEqual(["Edit", "Remove"]);
  });

  it("staff sees no actions on someone else's thread", () => {
    view(thread());
    expect(screen.queryByRole("group", { name: "Thread actions" })).toBeNull();
  });

  it("removed reply reads \"Removed by an admin\" when someone other than the author removed it", () => {
    view(thread({ canModerate: true }), [reply({ removed: true, removedBy: ADMIN, canRestore: true })]);
    expect(screen.getByText("Removed by an admin")).toBeTruthy();
    expect(screen.queryByText("Removed by the author")).toBeNull();
    expect(screen.getByRole("button", { name: "Restore" })).toBeTruthy();
  });

  it("removed reply reads \"Removed by the author\" when the author removed it", () => {
    view(thread({ canModerate: true }), [reply({ removed: true, removedBy: OTHER, canRestore: true })]);
    expect(screen.getByText("Removed by the author")).toBeTruthy();
    expect(screen.queryByText("Removed by an admin")).toBeNull();
  });

  it("a removed thread shows who removed it, offers Restore and no reply box", () => {
    view(thread({ removed: true, removedBy: AUTHOR, canModerate: true, canReply: false }));
    expect(screen.getByText("Removed by the author")).toBeTruthy();
    expect(within(threadActions()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Restore"]);
    expect(screen.queryByLabelText("Your reply")).toBeNull();
  });

  it("Edit opens the author's own Markdown in place", () => {
    view(thread({ canEdit: true, canRemove: true, source: "Where should the **worship team** park?" }));
    fireEvent.click(within(threadActions()).getByRole("button", { name: "Edit" }));
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("Where should the **worship team** park?");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  it("caps the thread body at the same 60ch measure as update posts", () => {
    view(thread());
    const body = screen.getByText("Where should the worship team park?").parentElement;
    expect(body?.className).toMatch(/max-w-\[60ch\]/);
  });

  it("lists attachments with a download button, and offers attaching only to the author", () => {
    const files = [{ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", name: "parking-map.pdf", kind: "PDF", size: "120 KB" }];
    view(thread({ attachments: files }));
    expect(screen.getByRole("button", { name: "Download parking-map.pdf" })).toBeTruthy();
    expect(screen.queryByText("Attach a file")).toBeNull();
    cleanup();
    view(thread({ attachments: files, canEdit: true, canAttach: true, canRemove: true }));
    expect(screen.getByText("Attach a file")).toBeTruthy();
  });

  it("a super admin gets Edit on someone else's thread and reply, but no attach controls", () => {
    const flags = { canEdit: true, canAttach: false, canRemove: true };
    view(thread({ ...flags, canModerate: true, source: "Where should the worship team park?" }), [reply({ ...flags, source: "Side lot" })]);
    expect(within(threadActions()).getByRole("button", { name: "Edit" })).toBeTruthy();
    const replyActions = screen.getByRole("group", { name: "Actions for Desmond Achebe’s reply" });
    expect(within(replyActions).getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.queryByText("Attach a file")).toBeNull();
  });

  it("thread meta sits 12px under the title, in unbreakable parts whose hidden dots are clipped at a line start", () => {
    view(thread({ edited: true }));
    // The meta row (author picture, then the line) sits 12px under the title.
    const row = document.querySelector("#thread-title + div") as HTMLElement;
    expect(row.className).toMatch(/\bmt-3\b/);
    const meta = row.querySelector(":scope > p") as HTMLElement;
    const clip = meta.querySelector(":scope > span") as HTMLElement;
    expect(clip.className).toMatch(/\boverflow-hidden\b/);
    // 4px on the start side keeps a link part's focus ring (2px offset + 2px width) visible; the 1.25em dot box
    // puts the glyph's ink about 3px past that clip edge at 14px.
    expect(clip.className.split(" ")).toEqual(expect.arrayContaining(["-m-1", "p-1"]));
    const line = clip.querySelector(":scope > span") as HTMLElement;
    // Logical margin, so the row is pulled toward the line start in either direction.
    expect(line.className.split(" ")).toContain("-ms-[1.25em]");
    expect(line.className).toMatch(/\bflex-wrap\b/);
    const parts = [...line.querySelectorAll(":scope > [data-meta-part]")] as HTMLElement[];
    expect(parts.length).toBeGreaterThanOrEqual(3);
    for (const p of parts) {
      expect(p.className).toMatch(/\bwhitespace-nowrap\b/);
      // A real dot node, hidden from assistive tech, before the part's own text.
      const dot = p.firstElementChild as HTMLElement;
      expect(dot.getAttribute("aria-hidden")).toBe("true");
      // Marked so the overflow guard reads its line-start clip as decoration.
      expect(dot.hasAttribute("data-clip-ok")).toBe(true);
      expect(dot.textContent).toBe("·");
      expect(dot.className.split(" ")).toContain("w-[1.25em]");
      expect(p.querySelector("[data-meta-text]")?.textContent).not.toContain("·");
      expect(p.className).not.toMatch(/before:content/);
    }
  });
});

describe("ThreadView reactions", () => {
  it("puts a reaction row under the opening post and each live reply, with the loaded counts", () => {
    const t = thread();
    const r = reply();
    const counts = summarize([{ emoji: "\u{1F64F}", skin_tone: null, user_id: OTHER }], AUTHOR);
    render(<ThreadView data={{ thread: t, replies: [r], reactions: { thread: counts, replies: {} } }} basePath="/portal/forum" />);
    const opening = screen.getByRole("group", { name: "Reactions to the opening post" });
    expect(within(opening).getByRole("button", { name: "React with praying hands (1)" })).toBeTruthy();
    const onReply = screen.getByRole("group", { name: `Reactions to ${r.author}’s reply` });
    expect(within(onReply).getByRole("button", { name: "React with praying hands (0)" })).toBeTruthy();
  });

  it("shows no reaction row on a removed post", () => {
    view(thread({ canModerate: true }), [reply({ removed: true, removedBy: ADMIN, canRestore: true })]);
    expect(screen.queryByRole("group", { name: /^Reactions to .*’s reply$/ })).toBeNull();
    cleanup();
    view(thread({ removed: true, removedBy: AUTHOR, canModerate: true, canReply: false }));
    expect(screen.queryByRole("group", { name: "Reactions to the opening post" })).toBeNull();
  });
});
