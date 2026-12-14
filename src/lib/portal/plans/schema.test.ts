import { describe, expect, it } from "vitest";
import { planUpdateSchema } from "./schema";

const MINISTRY = "22222222-2222-4222-8222-222222222222";
const FILE = "55555555-5555-4555-8555-555555555555";

describe("planUpdateSchema", () => {
  it("accepts a status with a file or with no file", () => {
    expect(planUpdateSchema.safeParse({ ministryId: MINISTRY, status: "initial", fileId: FILE, updatedAt: "2026-12-14T15:00:00.123456+00:00" }).success).toBe(true);
    expect(planUpdateSchema.safeParse({ ministryId: MINISTRY, status: "final", fileId: null, updatedAt: null }).success).toBe(true);
  });

  it("rejects an unknown status, a bad ministry id and a bad file id", () => {
    expect(planUpdateSchema.safeParse({ ministryId: MINISTRY, status: "approved", fileId: null }).success).toBe(false);
    expect(planUpdateSchema.safeParse({ ministryId: "youth", status: "initial", fileId: null }).success).toBe(false);
    expect(planUpdateSchema.safeParse({ ministryId: MINISTRY, status: "initial", fileId: "plan.pdf" }).success).toBe(false);
  });

  it("requires fileId to be present, even when null", () => {
    expect(planUpdateSchema.safeParse({ ministryId: MINISTRY, status: "initial", updatedAt: null }).success).toBe(false);
  });

  it("requires the loaded updatedAt, as a timestamp or null", () => {
    expect(planUpdateSchema.safeParse({ ministryId: MINISTRY, status: "initial", fileId: null }).success).toBe(false);
    expect(planUpdateSchema.safeParse({ ministryId: MINISTRY, status: "initial", fileId: null, updatedAt: "today" }).success).toBe(false);
  });
});
