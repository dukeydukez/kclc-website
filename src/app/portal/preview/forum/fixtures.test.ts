import { describe, expect, it } from "vitest";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { WORD_TITLE } from "./drafts/fixtures";
import { ADMIN_VIEWER, previewThread } from "./fixtures";

describe("forum preview fixtures", () => {
  it("the admin viewer is the one preview viewer, and the reply she can edit is hers", () => {
    const { replies } = previewThread("attachments", true);
    const editable = replies.filter((r) => r.canEdit);
    expect(editable.map((r) => r.author)).toEqual([PREVIEW_VIEWER.fullName]);
    expect(replies.some((r) => r.author === "Elena Rossiter" && r.canEdit)).toBe(false);
  });

  it("shows the posted Word This Week as a live General thread by the admin who posted it, with no replies yet", () => {
    const { thread, replies } = previewThread("word", true);
    expect(thread).toMatchObject({ title: WORD_TITLE, category: "general", author: PREVIEW_VIEWER.fullName });
    expect(thread.html).toContain("Isaiah 60, verses 1 to 3 (KJV)");
    expect(replies).toEqual([]);
  });

  it("posts the Word under the same admin who views the drafts preview, so “by you” and the thread’s author agree", () => {
    const { thread } = previewThread("word", true);
    expect(thread.authorId).toBe(ADMIN_VIEWER.uid);
    expect(thread.author).toBe(PREVIEW_VIEWER.fullName);
  });
});
