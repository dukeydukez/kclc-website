import { describe, expect, it } from "vitest";
import { NO_UNREAD } from "../seen/sections";
import { hasUnread, isNavActive, mobileTabs, navItems, showsPortalShell, type NavKey } from "./nav";

describe("navItems", () => {
  const labels = (v: { admin: boolean; plans: boolean }) => navItems(v).map((i) => i.label);

  it("navItems({ admin: false, plans: false }) includes Forum and excludes Plans and Admin", () => {
    expect(labels({ admin: false, plans: false })).toEqual(["Home", "Updates", "Calendar", "Files", "Forum", "Directory", "What’s new"]);
  });

  it("adds Plans after Forum when the viewer can see plans", () => {
    expect(labels({ admin: false, plans: true })).toEqual(["Home", "Updates", "Calendar", "Files", "Forum", "Plans", "Directory", "What’s new"]);
  });

  it("adds Admin last for admins", () => {
    const items = navItems({ admin: true, plans: true });
    expect(items.map((i) => i.label)).toEqual(["Home", "Updates", "Calendar", "Files", "Forum", "Plans", "Directory", "Admin", "What’s new"]);
    expect(items.at(-1)?.href).toBe("/portal/changes");
    expect(items.find((i) => i.key === "forum")?.href).toBe("/portal/forum");
    expect(items.find((i) => i.key === "plans")?.href).toBe("/portal/plans");
  });
});

describe("mobileTabs", () => {
  it("mobileTabs keeps Home, Updates, Calendar, Files in the bar and puts the rest under More", () => {
    const { tabs, more } = mobileTabs(navItems({ admin: true, plans: true }));
    expect(tabs.map((i) => i.label)).toEqual(["Home", "Updates", "Calendar", "Files"]);
    expect(more.map((i) => i.label)).toEqual(["Forum", "Plans", "Directory", "Admin", "What’s new"]);
  });

  it("returns new arrays and leaves the input alone", () => {
    const items = navItems({ admin: false, plans: false });
    const { tabs, more } = mobileTabs(items);
    expect(more.map((i) => i.label)).toEqual(["Forum", "Directory", "What’s new"]);
    expect(tabs).not.toBe(items);
    expect(items).toHaveLength(7);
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
      "/portal/about-you",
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

describe("hasUnread", () => {
  const all = { updates: true, calendar: true, forum: true, changes: true };

  it("is true for updates, calendar and forum only when their own flag is set", () => {
    expect(hasUnread("forum", { ...NO_UNREAD, forum: true })).toBe(true);
    expect(hasUnread("forum", { ...all, forum: false })).toBe(false);
    expect(hasUnread("updates", { ...NO_UNREAD, updates: true })).toBe(true);
    expect(hasUnread("calendar", { ...NO_UNREAD, calendar: true })).toBe(true);
    expect(hasUnread("calendar", NO_UNREAD)).toBe(false);
  });

  it("is true for changes only when its own flag is set", () => {
    expect(hasUnread("changes", { ...NO_UNREAD, changes: true })).toBe(true);
    expect(hasUnread("changes", { ...all, changes: false })).toBe(false);
    expect(hasUnread("files", { ...NO_UNREAD, changes: true })).toBe(false);
  });

  it("is false for home, files, plans, directory and admin whatever the flags say", () => {
    for (const key of ["home", "files", "plans", "directory", "admin"] as NavKey[]) {
      expect(hasUnread(key, all)).toBe(false);
    }
  });
});
