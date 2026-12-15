import { describe, expect, it } from "vitest";
import { commentSchema, planDatesSchema, reopenSchema, saveDraftSchema, submitSchema } from "./schema";

const MINISTRY = "22222222-2222-4222-8222-222222222222";
const SNAP = "33333333-3333-4333-8333-333333333333";
const comment = { ministryId: MINISTRY, section: 2, parentId: null, snapshotId: SNAP, body: "Looks good." };

describe("saveDraftSchema", () => {
  it("accepts a ministry, a revision and plan content", () => {
    expect(saveDraftSchema.safeParse({ ministryId: MINISTRY, revision: 0, content: { leader: "Ada" } }).success).toBe(true);
  });

  it("refuses a bad ministry id, a negative or fractional revision, and content the plan schema refuses", () => {
    expect(saveDraftSchema.safeParse({ ministryId: "youth", revision: 0, content: {} }).success).toBe(false);
    expect(saveDraftSchema.safeParse({ ministryId: MINISTRY, revision: -1, content: {} }).success).toBe(false);
    expect(saveDraftSchema.safeParse({ ministryId: MINISTRY, revision: 1.5, content: {} }).success).toBe(false);
    expect(saveDraftSchema.safeParse({ ministryId: MINISTRY, revision: 0, content: { spending: "Maybe" } }).success).toBe(false);
    expect(saveDraftSchema.safeParse({ ministryId: MINISTRY, revision: 0, content: "plan" }).success).toBe(false);
  });
});

describe("submitSchema", () => {
  it("needs a ministry id and a whole revision", () => {
    expect(submitSchema.safeParse({ ministryId: MINISTRY, revision: 3 }).success).toBe(true);
    expect(submitSchema.safeParse({ ministryId: MINISTRY }).success).toBe(false);
  });
});

describe("reopenSchema", () => {
  it("needs a reason of 1 to 500 characters after trimming", () => {
    expect(reopenSchema.safeParse({ ministryId: MINISTRY, reason: " Board asked for a change. " }).data?.reason).toBe(
      "Board asked for a change.",
    );
    expect(reopenSchema.safeParse({ ministryId: MINISTRY, reason: "   " }).success).toBe(false);
    expect(reopenSchema.safeParse({ ministryId: MINISTRY, reason: "x".repeat(501) }).success).toBe(false);
  });
});

describe("commentSchema", () => {
  it("accepts a comment, a reply, and an offline note with a real date", () => {
    expect(commentSchema.safeParse(comment).success).toBe(true);
    expect(commentSchema.safeParse({ ...comment, parentId: SNAP, snapshotId: null }).success).toBe(true);
    expect(commentSchema.safeParse({ ...comment, offline: { discussedOn: "2027-01-20" } }).success).toBe(true);
  });

  it("refuses an empty or over-long body, a section outside 0 to 10, and an offline note without a real date", () => {
    expect(commentSchema.safeParse({ ...comment, body: "  " }).success).toBe(false);
    expect(commentSchema.safeParse({ ...comment, body: "x".repeat(4001) }).success).toBe(false);
    expect(commentSchema.safeParse({ ...comment, body: "x".repeat(4000) }).success).toBe(true);
    expect(commentSchema.safeParse({ ...comment, section: 11 }).success).toBe(false);
    expect(commentSchema.safeParse({ ...comment, offline: { discussedOn: "2027-02-30" } }).success).toBe(false);
    expect(commentSchema.safeParse({ ...comment, offline: { discussedOn: "" } }).success).toBe(false);
    expect(commentSchema.safeParse({ ...comment, offline: {} }).success).toBe(false);
  });
});

describe("planDatesSchema", () => {
  it("takes three real dates or nulls", () => {
    expect(planDatesSchema.safeParse({ initialDue: "2027-01-11", revisedDue: null, boardSignoff: null }).success).toBe(true);
    expect(planDatesSchema.safeParse({ initialDue: "2027-13-01", revisedDue: null, boardSignoff: null }).success).toBe(false);
    expect(planDatesSchema.safeParse({ initialDue: null, revisedDue: null }).success).toBe(false);
  });
});
