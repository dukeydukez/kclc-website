// Pure navigation rules for the signed-in portal shell.
import { DEV_PREVIEW_PATH, isPublicPortalPath } from "../access";

export type NavKey = "home" | "updates" | "calendar" | "files" | "directory" | "admin";
export type NavItem = { key: NavKey; href: string; label: string };

const HOME = "/portal";

const STAFF_ITEMS: readonly NavItem[] = [
  { key: "home", href: HOME, label: "Home" },
  { key: "updates", href: "/portal/updates", label: "Updates" },
  { key: "calendar", href: "/portal/calendar", label: "Calendar" },
  { key: "files", href: "/portal/files", label: "Files" },
  { key: "directory", href: "/portal/directory", label: "Directory" },
];

const ADMIN_ITEM: NavItem = { key: "admin", href: "/portal/admin", label: "Admin" };

/** Screens that must stay bare: blocked people reach these, or they carry their own frame. */
const BARE_PREFIXES = ["/portal/pending", "/portal/security", DEV_PREVIEW_PATH] as const;

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** The tabs in order. Admin appears only when portal.can_administer() said yes. */
export function navItems(isAdmin: boolean): readonly NavItem[] {
  return isAdmin ? [...STAFF_ITEMS, ADMIN_ITEM] : STAFF_ITEMS;
}

/** Home is active only on /portal; every other tab covers its own subtree. */
export function isNavActive(href: string, pathname: string): boolean {
  return href === HOME ? pathname === HOME : under(pathname, href);
}

/** Whether a portal path renders inside the sidebar and tab bar. */
export function showsPortalShell(pathname: string | null): boolean {
  if (!pathname || !under(pathname, HOME)) return false;
  if (isPublicPortalPath(pathname)) return false;
  return !BARE_PREFIXES.some((p) => under(pathname, p));
}
