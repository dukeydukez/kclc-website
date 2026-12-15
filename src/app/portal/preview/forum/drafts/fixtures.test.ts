import { describe, expect, it } from "vitest";
import { BODY_MAX } from "@/lib/portal/word-drafts/schema";
import { FORUM_MARKDOWN, renderPostMarkdown } from "@/lib/portal/updates/markdown";
import { quoteInHtml } from "@/lib/portal/word-drafts/quote";
import { TITLE_MAX } from "@/lib/portal/forum/schema";
import { DRAFT_STATES, WORD_BODY, WORD_FLAGS, WORD_NOTICE, WORD_TITLE, previewWordDraft } from "./fixtures";

describe("word draft preview fixtures", () => {
  it("titles the post in the house format and fits the forum's limits", () => {
    expect(WORD_TITLE).toMatch(/^The Word This Week: .+ \(December 13, 2026\)$/);
    expect(WORD_TITLE.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(previewWordDraft("waiting").body.length).toBeLessThanOrEqual(BODY_MAX);
  });

  it("shows flags only in the flags state, and a thread only once posted", () => {
    expect(previewWordDraft("waiting").flags).toEqual([]);
    expect(previewWordDraft("flags").flags).toHaveLength(2);
    expect(previewWordDraft("posted")).toMatchObject({ status: "posted", threadId: expect.any(String) });
    expect(previewWordDraft("skipped")).toMatchObject({ status: "skipped", threadId: null });
    expect(DRAFT_STATES).toEqual(["waiting", "flags", "posted", "skipped"]);
  });

  it("quotes the post in every flag, so each one can show where it points", () => {
    const html = renderPostMarkdown(WORD_BODY, FORUM_MARKDOWN);
    for (const flag of WORD_FLAGS) expect(flag.quote && quoteInHtml(html, flag.quote)).toBe(true);
  });

  it("says when and by whom a posted or skipped draft was decided", () => {
    expect(previewWordDraft("waiting").decided).toBeNull();
    expect(previewWordDraft("posted").decided).toEqual({ at: "December 14 at 10:12 AM", by: "you" });
    expect(previewWordDraft("skipped").decided).toEqual({ at: "December 14 at 10:12 AM", by: "Elena Rossiter" });
  });

  it("uses curly quotes and spelled-out verse ranges", () => {
    for (const text of [WORD_BODY, WORD_NOTICE.summary ?? ""]) {
      expect(text).not.toContain('"');
      expect(text).not.toMatch(/\d+:\d+-\d+/);
    }
    expect(WORD_BODY).toContain("Isaiah 60, verses 1 to 3 (KJV)");
    expect(WORD_BODY).toContain("Genesis 1, verses 2 to 3");
  });

  it("keeps the copy free of em dashes", () => {
    for (const s of DRAFT_STATES) expect(JSON.stringify(previewWordDraft(s))).not.toContain("\u2014");
    expect(JSON.stringify(WORD_FLAGS)).not.toContain("\u2014");
  });
});
