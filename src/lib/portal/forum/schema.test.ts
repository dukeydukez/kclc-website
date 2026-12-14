import { describe, expect, it } from "vitest";
import { replySchema, threadSchema } from "./schema";

describe("forum schemas", () => {
  it("threadSchema rejects a 2-char title and an empty body; replySchema trims", () => {
    const short = threadSchema.safeParse({ category: "general", title: "Hi", body: "Hello" });
    expect(short.success).toBe(false);
    const empty = threadSchema.safeParse({ category: "general", title: "Sunday set-up", body: "   " });
    expect(empty.success).toBe(false);
    expect(replySchema.parse({ body: "  Amen  " })).toEqual({ body: "Amen" });
    expect(replySchema.safeParse({ body: "   " }).success).toBe(false);
  });

  it("threadSchema accepts every category key, trims, and refuses an unknown category", () => {
    for (const category of ["general", "prayer", "ideas", "upcoming", "help"]) {
      expect(threadSchema.safeParse({ category, title: "Sunday set-up", body: "Who has the keys?" }).success, category).toBe(true);
    }
    expect(threadSchema.parse({ category: "ideas", title: "  New idea  ", body: " Body " })).toEqual({
      category: "ideas",
      title: "New idea",
      body: "Body",
    });
    expect(threadSchema.safeParse({ category: "prayer-and-needs", title: "Sunday set-up", body: "x" }).success).toBe(false);
  });

  it("caps title at 120 and body at 10,000 characters", () => {
    expect(threadSchema.safeParse({ category: "general", title: "a".repeat(121), body: "x" }).success).toBe(false);
    expect(threadSchema.safeParse({ category: "general", title: "a".repeat(120), body: "x".repeat(10_000) }).success).toBe(true);
    expect(replySchema.safeParse({ body: "x".repeat(10_001) }).success).toBe(false);
  });
});
