// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WordDraftView } from "@/lib/portal/word-drafts/load";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const publishWordDraft = vi.fn();
const skipWordDraft = vi.fn();
vi.mock("@/lib/portal/word-drafts/actions", () => ({
  publishWordDraft: (...a: unknown[]) => publishWordDraft(...a),
  skipWordDraft: (...a: unknown[]) => skipWordDraft(...a),
}));

const { WordDraftReview } = await import("./WordDraftReview");

const ID = "55555555-5555-4555-8555-555555555555";
const THREAD = "66666666-6666-4666-8666-666666666666";
const draft = (over: Partial<WordDraftView> = {}): WordDraftView => ({
  id: ID,
  serviceDate: "December 13, 2026",
  preacher: "Pastor Patrick",
  videoUrl: "https://www.youtube.com/watch?v=abc",
  title: "Walking in the light",
  body: "Pastor opened with **John 8:12**.",
  flags: [
    { text: "Check the spelling of Brenae.", quote: null },
    { text: "Confirm the closing hymn.", quote: null },
  ],
  status: "draft",
  threadId: null,
  decided: null,
  ...over,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("WordDraftReview", () => {
  it("gives every meta part the video link's height, so they share one baseline", () => {
    render(<WordDraftReview draft={draft()} />);
    for (const text of ["December 13, 2026", "Pastor Patrick"]) expect(screen.getByText(text).className).toMatch(/\binline-flex min-h-11 items-center\b/);
    cleanup();
    render(<WordDraftReview draft={draft({ videoUrl: null })} />);
    expect(screen.getByText("Pastor Patrick").className).not.toContain("min-h-11");
  });

  it("shows the header, the flags, the editable fields, the preview and both buttons", () => {
    render(<WordDraftReview draft={draft()} />);
    expect(screen.getByText(/December 13, 2026/)).toBeTruthy();
    expect(screen.getByText(/Pastor Patrick/)).toBeTruthy();
    const video = screen.getByRole("link", { name: /Watch the service/ });
    expect(video.getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc");
    expect(video.getAttribute("target")).toBe("_blank");
    expect(video.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByRole("heading", { name: "Check before posting" })).toBeTruthy();
    expect(screen.getByText("Check the spelling of Brenae.")).toBeTruthy();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Walking in the light");
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("Pastor opened with **John 8:12**.");
    const preview = screen.getByRole("region", { name: "Preview: not posted yet" });
    // Scripture references are bound with a non-breaking space, as on the thread page.
    expect(preview.querySelector("strong")?.textContent).toBe("John\u00a08:12");
    expect(screen.getByRole("button", { name: "Post to the forum" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skip this week" })).toBeTruthy();
  });

  it("hides the flags section when there are none", () => {
    render(<WordDraftReview draft={draft({ flags: [] })} />);
    expect(screen.queryByRole("heading", { name: "Check before posting" })).toBeNull();
  });

  it("updates the preview as the reviewer types", () => {
    render(<WordDraftReview draft={draft()} />);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "A *new* line" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Fresh title" } });
    const preview = screen.getByRole("region", { name: "Preview: not posted yet" });
    expect(preview.querySelector("em")?.textContent).toBe("new");
    expect(preview.textContent).toContain("Fresh title");
  });

  it("posts the edited title and body", async () => {
    publishWordDraft.mockResolvedValue({ ok: true, id: THREAD });
    render(<WordDraftReview draft={draft()} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Fresh title" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Post to the forum" })));
    expect(publishWordDraft).toHaveBeenCalledWith(ID, { title: "Fresh title", body: "Pastor opened with **John 8:12**." });
  });

  it("shows field errors and moves focus to the first one", async () => {
    publishWordDraft.mockResolvedValue({ ok: false, error: "Check the highlighted fields.", fieldErrors: { title: "Use at least 3 characters." } });
    render(<WordDraftReview draft={draft()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Post to the forum" })));
    expect(screen.getByText("Use at least 3 characters.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Title"));
  });

  it("shows the already-decided message from the server", async () => {
    publishWordDraft.mockResolvedValue({ ok: false, error: "This week’s draft has already been posted or skipped." });
    render(<WordDraftReview draft={draft()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Post to the forum" })));
    expect(screen.getByRole("alert").textContent).toBe("This week’s draft has already been posted or skipped.");
  });

  it("asks for confirmation before skipping", async () => {
    skipWordDraft.mockResolvedValue({ ok: true });
    render(<WordDraftReview draft={draft()} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip this week" }));
    expect(skipWordDraft).not.toHaveBeenCalled();
    const yes = screen.getByRole("button", { name: "Yes, skip this week" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep the draft" }));
    await act(async () => fireEvent.click(yes));
    expect(skipWordDraft).toHaveBeenCalledWith(ID);
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByText("Skipped")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Post to the forum" })).toBeNull();
  });

  it("can back out of skipping, and focus returns to Skip this week", () => {
    render(<WordDraftReview draft={draft()} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip this week" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep the draft" }));
    expect(screen.queryByRole("button", { name: "Yes, skip this week" })).toBeNull();
    expect(skipWordDraft).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Skip this week" }));
  });

  // Guards a latent bug: the back-out flag used to stay set. Today the Skip button is still
  // disabled (pending) when that effect re-runs, so focus() was a no-op and this passed
  // before the fix too; it fails if the flag is ever left set while the button is enabled.
  it("after backing out once, a failed skip leaves focus on the alert", async () => {
    skipWordDraft.mockResolvedValue({ ok: false, error: "This week’s draft has already been posted or skipped." });
    render(<WordDraftReview draft={draft()} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip this week" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep the draft" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip this week" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, skip this week" })));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("This week’s draft has already been posted or skipped.");
    expect(document.activeElement).toBe(alert.parentElement);
  });

  it("does not move focus to Skip this week on first render", () => {
    render(<WordDraftReview draft={draft()} />);
    expect(document.activeElement).toBe(document.body);
  });

  it("disables both confirmation buttons while a skip is pending", async () => {
    skipWordDraft.mockReturnValue(new Promise(() => {}));
    render(<WordDraftReview draft={draft()} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip this week" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, skip this week" })));
    expect((screen.getByRole("button", { name: /Skipping/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Keep the draft" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("autolinks bare addresses in the preview, as the thread page does", () => {
    render(<WordDraftReview draft={draft({ body: "See www.kclcministries.org" })} />);
    const preview = screen.getByRole("region", { name: "Preview: not posted yet" });
    expect(preview.querySelector("a")?.getAttribute("href")).toBe("https://www.kclcministries.org");
  });

  it("titles a waiting draft Review this week’s post", () => {
    render(<WordDraftReview draft={draft()} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Review this week’s post");
  });

  it.each(["posted", "skipped"] as const)("titles a %s draft This week’s post", (status) => {
    render(<WordDraftReview draft={draft({ status, threadId: status === "posted" ? THREAD : null })} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("This week’s post");
  });

  it("disables both buttons while an action is pending", async () => {
    publishWordDraft.mockReturnValue(new Promise(() => {}));
    render(<WordDraftReview draft={draft()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Post to the forum" })));
    expect((screen.getByRole("button", { name: /Posting/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Skip this week" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows a posted draft as Already posted with the thread link and no buttons", () => {
    render(<WordDraftReview draft={draft({ status: "posted", threadId: THREAD, decided: { at: "December 14 at 10:12 AM", by: "you" } })} />);
    expect(screen.getByText("Posted December 14 at 10:12 AM by you")).toBeTruthy();
    expect(screen.getByText("Already posted")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open the thread/ }).getAttribute("href")).toBe(`/portal/forum/${THREAD}`);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByLabelText("Title")).toBeNull();
  });

  it("shows a skipped draft as Skipped with no buttons", () => {
    render(<WordDraftReview draft={draft({ status: "skipped", decided: { at: "December 14 at 10:12 AM", by: "Elena Rossiter" } })} />);
    expect(screen.getByText("Skipped December 14 at 10:12 AM by Elena Rossiter")).toBeTruthy();
    expect(screen.getByText("Skipped")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("WordDraftReview, round 2", () => {
  const quoted = () =>
    draft({
      body: "- **R**espond: Pastor Dennis, last week\n\n*Arise, shine;* for thy light is come. See [the service](https://www.youtube.com/watch?v=abc).",
      flags: [
        { text: "Check the name.", quote: "Respond: Pastor Dennis, last week" },
        { text: "Check the verse.", quote: "Arise, shine; for thy light" },
        { text: "Not in the post.", quote: "Pastor Denis" },
        { text: "No quote.", quote: null },
      ],
    });

  it("offers Show me only for quotes found in the preview", () => {
    render(<WordDraftReview draft={quoted()} />);
    expect(screen.getAllByRole("button", { name: /^Show me/ })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Show me: Respond: Pastor Dennis, last week" })).toBeTruthy();
  });

  it("Show me highlights the quote in the preview and moves focus to it", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<WordDraftReview draft={quoted()} />);
    fireEvent.click(screen.getByRole("button", { name: "Show me: Arise, shine; for thy light" }));
    const preview = screen.getByRole("region", { name: "Preview: not posted yet" });
    const marks = [...preview.querySelectorAll("mark")];
    expect(marks.map((m) => m.textContent).join("")).toBe("Arise, shine; for thy light");
    expect(document.activeElement).toBe(marks[0]);
    expect(scroll).toHaveBeenCalled();
    // A second Show me clears the first highlight.
    fireEvent.click(screen.getByRole("button", { name: "Show me: Respond: Pastor Dennis, last week" }));
    expect([...preview.querySelectorAll("mark")].map((m) => m.textContent).join("")).toBe("Respond: Pastor Dennis, last week");
  });

  it("keeps the flags box to a readable width", () => {
    render(<WordDraftReview draft={draft()} />);
    expect(screen.getByRole("region", { name: "Check before posting" }).className).toContain("max-w-[70ch]");
  });

  it("labels the preview as not posted yet and keeps its links out of the Tab order", () => {
    render(<WordDraftReview draft={quoted()} />);
    const link = screen.getByRole("region", { name: "Preview: not posted yet" }).querySelector("a");
    expect(link?.getAttribute("tabindex")).toBe("-1");
    expect(link?.getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc");
  });

  it("puts the fields behind a closed Edit the text disclosure on small screens", () => {
    render(<WordDraftReview draft={draft()} />);
    const toggle = screen.getByRole("button", { name: "Edit the text" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(panel?.className).toContain("hidden");
    expect(panel?.className).toContain("lg:block");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel?.className.split(" ")).not.toContain("hidden");
  });

  it("opens the disclosure on field errors before focusing the first field", async () => {
    publishWordDraft.mockResolvedValue({ ok: false, error: "Check the highlighted fields.", fieldErrors: { body: "Write between 1 and 10,000 characters." } });
    render(<WordDraftReview draft={draft()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Post to the forum" })));
    expect(screen.getByRole("button", { name: "Edit the text" }).getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Message"));
  });

  it("wraps the title in a two-row field that won't take a new line", () => {
    render(<WordDraftReview draft={draft()} />);
    const title = screen.getByLabelText("Title") as HTMLTextAreaElement;
    expect(title.tagName).toBe("TEXTAREA");
    expect(title.rows).toBe(2);
    fireEvent.change(title, { target: { value: "Line one\nline two" } });
    expect(title.value).toBe("Line one line two");
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    title.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
  });

  it("gives both skip answers the same secondary style", () => {
    render(<WordDraftReview draft={draft()} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip this week" }));
    const yes = screen.getByRole("button", { name: "Yes, skip this week" }).className;
    expect(screen.getByRole("button", { name: "Keep the draft" }).className).toBe(yes);
    expect(yes).toContain("border-navy");
  });

  it("keeps the actions in reach: sticky above the tab bar, and sticky in the form column from lg", () => {
    render(<WordDraftReview draft={draft()} />);
    const bar = screen.getByRole("button", { name: "Post to the forum" }).closest("[data-word-actions]");
    expect(bar?.className).toMatch(/\bsticky\b/);
    expect(bar?.className).toContain("bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))]");
    expect(bar?.className).toContain("lg:top-6");
  });

  it("leaves out who decided when it isn't known", () => {
    render(<WordDraftReview draft={draft({ status: "posted", threadId: THREAD, decided: { at: "December 14 at 10:12 AM", by: null } })} />);
    expect(screen.getByText("Posted December 14 at 10:12 AM")).toBeTruthy();
  });
});
