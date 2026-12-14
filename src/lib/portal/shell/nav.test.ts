import { describe, expect, it } from "vitest";
import { isNavActive, navItems, showsPortalShell } from "./nav";

describe("navItems", () => {
  it("lists the five staff sections in order, without Admin for non-admins", () => {
    expect(navItems(false).map((i) => i.label)).toEqual(["Home", "Updates", "Calendar", "Files", "Directory"]);
  });

  it("adds Admin last for admins", () => {
    const items = navItems(true);
    expect(items.map((i) => i.label)).toEqual(["Home", "Updates", "Calendar", "Files", "Directory", "Admin"]);
    expect(items.at(-1)?.href).toBe("/portal/admin");
  });
});

describe("isNavActive", () => {
  it("marks Home only on /portal itself", () => {
    expect(isNavActive("/portal", "/portal")).toBe(true);
    expect(isNavActive("/portal", "/portal/calendar")).toBe(false);
  });

  it("marks a section on its own path and below it", () => {
    expect(isNavActive("/portal/calendar", "/portal/calendar")).toBe(true);
    expect(isNavActive("/portal/calendar", "/portal/calendar/new")).toBe(true);
    expect(isNavActive("/portal/admin", "/portal/admin/people")).toBe(true);
  });

  it("ignores look-alike paths", () => {
    expect(isNavActive("/portal/files", "/portal/filesx")).toBe(false);
  });
});

describe("showsPortalShell", () => {
  it("wraps signed-in screens", () => {
    for (const p of ["/portal", "/portal/admin", "/portal/admin/people", "/portal/account", "/portal/calendar"]) {
      expect(showsPortalShell(p)).toBe(true);
    }
  });

  it("leaves signed-out, pending, two-step and preview screens bare", () => {
    for (const p of [
      "/portal/sign-in",
      "/portal/sign-up",
      "/portal/forgot",
      "/portal/reset",
      "/portal/auth/confirm",
      "/portal/pending",
      "/portal/security/setup",
      "/portal/security/verify",
      "/portal/preview",
    ]) {
      expect(showsPortalShell(p)).toBe(false);
    }
  });

  it("is false outside the portal and for a missing path", () => {
    expect(showsPortalShell("/about")).toBe(false);
    expect(showsPortalShell(null)).toBe(false);
  });
});
