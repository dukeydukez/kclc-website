import { describe, expect, it } from "vitest";
import { forumPathFor, isForumPathFor } from "./paths";

const THREAD = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const OTHER = "99999999-9999-4999-8999-999999999999";

describe("forum storage paths", () => {
  it("forumPathFor starts with forum/<threadId>/ and isUploadPathFor-style check rejects another thread", () => {
    const path = forumPathFor(THREAD, "plan.pdf");
    expect(path).toMatch(new RegExp(`^forum/${THREAD}/[0-9a-f-]{36}-plan\\.pdf$`));
    expect(isForumPathFor(path, THREAD, "plan.pdf")).toBe(true);
    expect(isForumPathFor(path, OTHER, "plan.pdf")).toBe(false);
    expect(isForumPathFor(forumPathFor(OTHER, "plan.pdf"), THREAD, "plan.pdf")).toBe(false);
  });

  it("lowercases the thread id and refuses a different name, a nested path or a malformed thread id", () => {
    const path = forumPathFor(THREAD.toUpperCase(), "plan.pdf");
    expect(path.startsWith(`forum/${THREAD}/`)).toBe(true);
    expect(isForumPathFor(path, THREAD.toUpperCase(), "plan.pdf")).toBe(true);
    expect(isForumPathFor(path, THREAD, "other.pdf")).toBe(false);
    expect(isForumPathFor(`forum/${THREAD}/x/${path.split("/")[2]}`, THREAD, "plan.pdf")).toBe(false);
    expect(isForumPathFor(path.replace("forum/", ""), THREAD, "plan.pdf")).toBe(false);
    expect(isForumPathFor(path, "../etc", "plan.pdf")).toBe(false);
  });
});
