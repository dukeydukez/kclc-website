import { describe, expect, it } from "vitest";
import { mapForumError } from "./errors";

// Messages are the exact text Task 1's guards raise (20261215000100_portal_forum.sql).
describe("mapForumError", () => {
  it("mapForumError maps 54000 to the posting-quickly message", () => {
    expect(mapForumError({ code: "54000", message: "too many forum posts in the last hour" })).toBe(
      "You’re posting quickly. Try again in a little while.",
    );
  });

  it("maps the locked-thread refusal before the generic 42501", () => {
    expect(mapForumError({ code: "42501", message: "thread is locked" })).toBe("This thread is locked.");
  });

  it("maps a non-admin change to a removed post", () => {
    expect(mapForumError({ code: "42501", message: "this post has been removed" })).toBe("This post has been removed.");
  });

  it("maps the five-attachment cap", () => {
    expect(mapForumError({ code: "23514", message: "a post can have at most 5 attachments" })).toBe("A post can have up to 5 files.");
  });

  it("maps any other 42501 to the generic refusal", () => {
    for (const message of [
      "only the post author can attach files to it",
      "only an admin can pin or lock threads",
      "new row violates row-level security policy for table \"forum_replies\"",
      "",
    ]) {
      expect(mapForumError({ code: "42501", message }), message).toBe("You can’t do that here.");
    }
  });

  it("falls back to the Phase 1 generic for everything else, including other check failures", () => {
    expect(mapForumError({ code: "23514", message: "new row violates check constraint" })).toBe("Something went wrong. Please try again.");
    expect(mapForumError({ code: "PGRST301" })).toBe("Something went wrong. Please try again.");
    expect(mapForumError(null)).toBe("Something went wrong. Please try again.");
    expect(mapForumError(new Error("boom"))).toBe("Something went wrong. Please try again.");
  });
});
