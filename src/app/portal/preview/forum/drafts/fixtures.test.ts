import { describe, expect, it } from "vitest";
import { BODY_MAX } from "@/lib/portal/word-drafts/schema";
import { TITLE_MAX } from "@/lib/portal/forum/schema";
import { DRAFT_STATES, WORD_FLAGS, WORD_TITLE, previewWordDraft } from "./fixtures";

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

  it("keeps the copy free of em dashes", () => {
    for (const s of DRAFT_STATES) expect(JSON.stringify(previewWordDraft(s))).not.toContain("\u2014");
    expect(WORD_FLAGS.join(" ")).not.toContain("\u2014");
  });
});
