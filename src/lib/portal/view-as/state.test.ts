import { describe, expect, it } from "vitest";
import { viewStateFrom } from "./state";

const REAL = {
  status: "approved",
  church_role: "super_admin",
  mfa_required_from: "2027-01-05",
  details_answered_at: "2026-12-20T15:00:00Z",
  sensitive_member: true,
};

const NOT_VIEWING = {
  ...REAL,
  viewing_as_id: null,
  viewing_as_name: null,
  viewing_as_role: null,
  viewing_as_ministries: null,
  viewing_as_mfa_enrolled: null,
  view_expires_at: null,
  view_lapsed: null,
};

const TARGET = "22222222-2222-4222-8222-222222222222";

describe("viewStateFrom", () => {
  it("not viewing when viewing_as_id is null", () => {
    expect(viewStateFrom(NOT_VIEWING)).toEqual({
      real: {
        status: "approved",
        churchRole: "super_admin",
        mfaRequiredFrom: "2027-01-05",
        detailsAnswered: true,
        sensitiveMember: true,
      },
      viewingAs: null,
      lapsed: null,
    });
  });

  it("viewing builds ViewingAs", () => {
    const state = viewStateFrom({
      ...NOT_VIEWING,
      viewing_as_id: TARGET,
      viewing_as_name: "Celine Robinson",
      viewing_as_role: "staff",
      viewing_as_ministries: ["Media", "Graphics"],
      viewing_as_mfa_enrolled: false,
      view_expires_at: "2026-12-27T18:30:00Z",
    });
    expect(state.viewingAs).toEqual({
      id: TARGET,
      name: "Celine Robinson",
      firstName: "Celine",
      role: "staff",
      ministries: ["Media", "Graphics"],
      expiresAt: "2026-12-27T18:30:00Z",
      mfaEnrolled: false,
    });
    expect(state.real.churchRole).toBe("super_admin");
    expect(state.lapsed).toBeNull();
  });

  it("falls back to the full name when there is no first name", () => {
    const state = viewStateFrom({ ...NOT_VIEWING, viewing_as_id: TARGET, viewing_as_name: "Smith, Keisha", viewing_as_role: "staff", view_expires_at: "2026-12-27T18:30:00Z" });
    expect(state.viewingAs?.firstName).toBe("Smith, Keisha");
    expect(state.viewingAs?.ministries).toEqual([]);
    expect(state.viewingAs?.mfaEnrolled).toBe(false);
  });

  it("lapsed passes through", () => {
    expect(viewStateFrom({ ...NOT_VIEWING, view_lapsed: "expired" }).lapsed).toBe("expired");
    expect(viewStateFrom({ ...NOT_VIEWING, view_lapsed: "access" }).lapsed).toBe("access");
    expect(viewStateFrom({ ...NOT_VIEWING, view_lapsed: "something" }).lapsed).toBeNull();
  });

  it("a missing row gives undefined status", () => {
    for (const row of [null, undefined]) {
      const state = viewStateFrom(row);
      expect(state.real.status).toBeUndefined();
      expect(state.real.churchRole).toBeUndefined();
      expect(state.viewingAs).toBeNull();
      expect(state.lapsed).toBeNull();
    }
  });

  it("a viewing row with a bad id or role is not viewing", () => {
    expect(viewStateFrom({ ...NOT_VIEWING, viewing_as_id: "not-a-uuid", viewing_as_name: "X", viewing_as_role: "staff" }).viewingAs).toBeNull();
    expect(viewStateFrom({ ...NOT_VIEWING, viewing_as_id: TARGET, viewing_as_name: "X", viewing_as_role: "pope" }).viewingAs).toBeNull();
  });
});
