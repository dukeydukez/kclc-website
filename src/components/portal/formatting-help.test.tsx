// @vitest-environment jsdom
// One shared formatting hint for the forum and updates forms: a plain line,
// with the Markdown syntax behind a 44px "Formatting help" disclosure.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewForm } from "@/app/portal/preview/updates/fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("@/lib/portal/forum/actions", () => ({ createReply: vi.fn(), editReply: vi.fn(), editThread: vi.fn(), createThread: vi.fn() }));
vi.mock("@/lib/portal/updates/actions", () => ({ createPost: vi.fn(), editPost: vi.fn() }));

const { FORMAT_HINT } = await import("./FormattingHelp");
const { ThreadForm } = await import("./forum/ThreadForm");
const { ReplyForm } = await import("./forum/ReplyForm");
const { PostForm } = await import("./updates/PostForm");

afterEach(cleanup);

const FORMS = {
  "new thread": () => <ThreadForm basePath="/portal/forum" initial={{ category: "general", title: "", body: "" }} />,
  reply: () => <ReplyForm threadId="00000000-0000-4000-8000-000000000701" />,
  "updates post": () => <PostForm basePath="/portal/updates" data={previewForm()} />,
};

describe("formatting hint", () => {
  it("reads as plain words, with no raw syntax", () => {
    expect(FORMAT_HINT).toBe("Leave a blank line between paragraphs. Start a line with a dash for a list.");
  });

  for (const [name, Form] of Object.entries(FORMS)) {
    it(`${name}: plain hint, then a 44px Formatting help disclosure with the syntax in monospace chips`, () => {
      render(<Form />);
      expect(screen.getByText(FORMAT_HINT)).toBeTruthy();
      const summary = screen.getByText("Formatting help").closest("summary") as HTMLElement;
      expect(summary.className).toMatch(/\bmin-h-11\b/);
      const chips = [...(summary.parentElement as HTMLElement).querySelectorAll("code")].map((c) => c.textContent);
      expect(chips).toEqual(["**bold**", "*italic*", "- item", "[link text](https://…)"]);
      for (const c of (summary.parentElement as HTMLElement).querySelectorAll("code")) expect(c.className).toMatch(/\bfont-mono\b/);
    });
  }

  it("forum forms say pasted web addresses become links; the updates form doesn't promise it", () => {
    const pasted = /Paste a web address and it becomes a link\./;
    for (const form of [FORMS["new thread"], FORMS.reply]) {
      render(form());
      expect(screen.getByText(pasted)).toBeTruthy();
      cleanup();
    }
    render(FORMS["updates post"]());
    expect(screen.queryByText(pasted)).toBeNull();
  });
});
