import { describe, expect, it } from "vitest";
import {
  approveSchema,
  canRemoveAdmin,
  churchRoleSchema,
  defaultMfaRequiredFrom,
  folderSchema,
  keyDateSchema,
  ministrySchema,
  mfaDateSchema,
} from "./schema";

const ID = "11111111-1111-4111-8111-111111111111";
const MIN = "22222222-2222-4222-8222-222222222222";

describe("approveSchema", () => {
  it("approve input requires at least one membership for staff", () => {
    expect(approveSchema.safeParse({ profileId: ID, churchRole: "staff", memberships: [] }).success).toBe(false);
    expect(
      approveSchema.safeParse({ profileId: ID, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })
        .success,
    ).toBe(true);
  });

  it("lets leadership and admin be approved without a ministry", () => {
    expect(approveSchema.safeParse({ profileId: ID, churchRole: "leadership", memberships: [] }).success).toBe(true);
    expect(approveSchema.safeParse({ profileId: ID, churchRole: "admin", memberships: [] }).success).toBe(true);
  });

  it("rejects unknown church_role", () => {
    expect(churchRoleSchema.safeParse("owner").success).toBe(false);
    expect(
      approveSchema.safeParse({ profileId: ID, churchRole: "superuser", memberships: [{ ministryId: MIN, role: "team" }] })
        .success,
    ).toBe(false);
  });

  it("rejects a profile id that isn't a UUID and an unknown ministry role", () => {
    expect(approveSchema.safeParse({ profileId: "x", churchRole: "admin", memberships: [] }).success).toBe(false);
    expect(
      approveSchema.safeParse({ profileId: ID, churchRole: "staff", memberships: [{ ministryId: MIN, role: "boss" }] })
        .success,
    ).toBe(false);
  });

  it("collapses a ministry chosen twice into one membership, keeping lead", () => {
    const parsed = approveSchema.parse({
      profileId: ID,
      churchRole: "staff",
      memberships: [
        { ministryId: MIN, role: "team" },
        { ministryId: MIN, role: "lead" },
      ],
    });
    expect(parsed.memberships).toEqual([{ ministryId: MIN, role: "lead" }]);
  });
});

describe("canRemoveAdmin", () => {
  it("last-admin guard: canRemoveAdmin(adminCount=1, targetIsSelf=true) === false", () => {
    expect(canRemoveAdmin(1, true)).toBe(false);
  });

  it("allows removing your own admin role when another admin remains", () => {
    expect(canRemoveAdmin(2, true)).toBe(true);
  });

  it("allows removing another admin, since the caller stays an admin", () => {
    expect(canRemoveAdmin(2, false)).toBe(true);
  });

  it("refuses when the count says there are no admins at all", () => {
    expect(canRemoveAdmin(0, true)).toBe(false);
    expect(canRemoveAdmin(0, false)).toBe(false);
  });
});

describe("defaultMfaRequiredFrom", () => {
  it("is Toronto today plus seven days", () => {
    // 2026-12-14 03:00 UTC is still December 13 in Toronto.
    expect(defaultMfaRequiredFrom(Date.UTC(2026, 11, 14, 3))).toBe("2026-12-20");
  });

  it("crosses month and year ends", () => {
    expect(defaultMfaRequiredFrom(Date.UTC(2026, 11, 28, 17))).toBe("2027-01-04");
  });
});

describe("mfaDateSchema", () => {
  it("accepts a real date or null", () => {
    expect(mfaDateSchema.safeParse("2027-02-28").success).toBe(true);
    expect(mfaDateSchema.safeParse(null).success).toBe(true);
  });

  it("rejects impossible or badly shaped dates", () => {
    expect(mfaDateSchema.safeParse("2027-02-30").success).toBe(false);
    expect(mfaDateSchema.safeParse("Feb 1").success).toBe(false);
  });
});

describe("folderSchema", () => {
  it("needs a ministry for a ministry folder", () => {
    expect(folderSchema.safeParse({ name: "Youth files", visibility: "ministry", ministryId: null }).success).toBe(false);
    expect(folderSchema.safeParse({ name: "Youth files", visibility: "ministry", ministryId: MIN }).success).toBe(true);
  });

  it("keeps leadership folders church-wide", () => {
    expect(folderSchema.safeParse({ name: "Board", visibility: "leadership", ministryId: MIN }).success).toBe(false);
    expect(folderSchema.safeParse({ name: "Board", visibility: "leadership", ministryId: null }).success).toBe(true);
  });

  it("lets an all-staff folder be church-wide or a ministry's", () => {
    expect(folderSchema.safeParse({ name: "Forms", visibility: "all", ministryId: null }).success).toBe(true);
    expect(folderSchema.safeParse({ name: "Forms", visibility: "all", ministryId: MIN }).success).toBe(true);
  });
});

describe("ministrySchema and keyDateSchema", () => {
  it("validates the slug shape the database enforces", () => {
    expect(ministrySchema.safeParse({ name: "Youth", slug: "youth-ministry" }).success).toBe(true);
    expect(ministrySchema.safeParse({ name: "Youth", slug: "Youth Ministry" }).success).toBe(false);
  });

  it("needs a real date and a label", () => {
    expect(keyDateSchema.safeParse({ date: "2027-01-31", label: "All-staff meeting (proposed)" }).success).toBe(true);
    expect(keyDateSchema.safeParse({ date: "2027-13-01", label: "x" }).success).toBe(false);
    expect(keyDateSchema.safeParse({ date: "2027-01-31", label: "  " }).success).toBe(false);
  });
});
