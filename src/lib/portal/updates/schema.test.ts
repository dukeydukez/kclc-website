import { describe, expect, it } from "vitest";
import { editSchema, postFormValues, postSchema } from "./schema";

const MINISTRY = "00000000-0000-4000-8000-000000000101";
const valid = { title: "Youth night moves to Friday", body: "See you there.", ministryId: MINISTRY };

describe("postSchema", () => {
  it("postSchema rejects empty body", () => {
    const out = postSchema.safeParse({ ...valid, body: "   " });
    expect(out.success).toBe(false);
    if (!out.success) expect(out.error.issues[0]?.path).toEqual(["body"]);
  });

  it("accepts a ministry post and a church-wide post", () => {
    expect(postSchema.safeParse(valid).success).toBe(true);
    expect(postSchema.safeParse({ ...valid, ministryId: null }).success).toBe(true);
  });

  it("keeps the title between 3 and 120 characters after trimming", () => {
    expect(postSchema.safeParse({ ...valid, title: "  ab  " }).success).toBe(false);
    expect(postSchema.safeParse({ ...valid, title: "abc" }).success).toBe(true);
    expect(postSchema.safeParse({ ...valid, title: "x".repeat(120) }).success).toBe(true);
    expect(postSchema.safeParse({ ...valid, title: "x".repeat(121) }).success).toBe(false);
  });

  it("caps the body at 10,000 characters", () => {
    expect(postSchema.safeParse({ ...valid, body: "x".repeat(10_000) }).success).toBe(true);
    expect(postSchema.safeParse({ ...valid, body: "x".repeat(10_001) }).success).toBe(false);
  });

  it("takes an optional Manifest priority and rejects anything else", () => {
    expect(postSchema.safeParse({ ...valid, priority: "growth" }).data?.priority).toBe("growth");
    expect(postSchema.safeParse({ ...valid, priority: undefined }).success).toBe(true);
    expect(postSchema.safeParse({ ...valid, priority: "urgent" }).success).toBe(false);
  });

  it("rejects a ministry id that isn't a uuid", () => {
    expect(postSchema.safeParse({ ...valid, ministryId: "youth" }).success).toBe(false);
  });
});

describe("editSchema", () => {
  it("needs a post id and leaves the ministry alone", () => {
    expect(editSchema.safeParse({ title: "Hello", body: "Body" }).success).toBe(false);
    const out = editSchema.safeParse({ postId: MINISTRY, title: "Hello", body: "Body", ministryId: null });
    expect(out.success).toBe(true);
    expect(out.data).not.toHaveProperty("ministryId");
  });
});

describe("postFormValues", () => {
  const form = (entries: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(entries)) fd.set(k, v);
    return fd;
  };

  it("reads church-wide as null and a blank priority as none", () => {
    expect(postFormValues(form({ title: "T", body: "B", ministryId: "church-wide", priority: "" }))).toEqual({
      title: "T",
      body: "B",
      ministryId: null,
      priority: undefined,
    });
  });

  it("passes a ministry id and priority through", () => {
    expect(postFormValues(form({ title: "T", body: "B", ministryId: MINISTRY, priority: "impact" }))).toMatchObject({
      ministryId: MINISTRY,
      priority: "impact",
    });
  });
});
