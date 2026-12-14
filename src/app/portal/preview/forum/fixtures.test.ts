import { describe, expect, it } from "vitest";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { previewThread } from "./fixtures";

describe("forum preview fixtures", () => {
  it("the admin viewer is the one preview viewer, and the reply she can edit is hers", () => {
    const { replies } = previewThread("attachments", true);
    const editable = replies.filter((r) => r.canEdit);
    expect(editable.map((r) => r.author)).toEqual([PREVIEW_VIEWER.fullName]);
    expect(replies.some((r) => r.author === "Elena Rossiter" && r.canEdit)).toBe(false);
  });
});
