// Pure navigation rules for the signed-in portal shell.
import { CHANGES_PATH } from "../changes/path";
import { ABOUT_YOU, DEV_PREVIEW_PATH, isPublicPortalPath } from "../access";
import type { OnlineMe } from "../online/presence";
import { SEEN_SECTIONS, type SeenSection, type UnreadFlags } from "../seen/sections";
import type { ViewAsBanner } from "../view-as/state";

export type NavKey = "home" | "updates" | "calendar" | "files" | "forum" | "plans" | "directory" | "admin" | "changes";
export type NavItem = { key: NavKey; href: string; label: string };

const HOME = "/portal";

/**
 * What the shell may show: Admin when can_administer(), Plans for leadership-or-above
 * or any ministry lead, which sections have something new since the last visit, and who
 * the viewer is for "Online now" (`me`, null when signed out or on failure).
 * `viewAs` is set while a Super Admin views the portal as someone (read-only);
 * `viewEnded` is "expired" on the request where the proxy ended a lapsed view.
 */
export type ShellViewer = {
  admin: boolean;
  plans: boolean;
  unread: UnreadFlags;
  me: OnlineMe | null;
  viewAs: ViewAsBanner | null;
  viewEnded: "expired" | null;
};

const HEAD_ITEMS: readonly NavItem[] = [
  { key: "home", href: HOME, label: "Home" },
  { key: "updates", href: "/portal/updates", label: "Updates" },
  { key: "calendar", href: "/portal/calendar", label: "Calendar" },
  { key: "files", href: "/portal/files", label: "Files" },
  { key: "forum", href: "/portal/forum", label: "Forum" },
];

const PLANS_ITEM: NavItem = { key: "plans", href: "/portal/plans", label: "Plans" };
const DIRECTORY_ITEM: NavItem = { key: "directory", href: "/portal/directory", label: "Directory" };
const ADMIN_ITEM: NavItem = { key: "admin", href: "/portal/admin", label: "Admin" };
const CHANGES_ITEM: NavItem = { key: "changes", href: CHANGES_PATH, label: "What’s new" };

/** How many items the mobile tab bar holds before the More sheet. */
const MOBILE_TAB_COUNT = 4;

/** Screens that must stay bare: blocked people reach these, or they carry their own frame. */
const BARE_PREFIXES = ["/portal/pending", ABOUT_YOU, "/portal/security", DEV_PREVIEW_PATH] as const;

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * The sections in order: Home, Updates, Calendar, Files, Forum, Plans (when
 * `plans`), Directory, Admin (when `admin`), What’s new. Navigation only; pages check again.
 */
export function navItems({ admin, plans }: Pick<ShellViewer, "admin" | "plans">): readonly NavItem[] {
  return [...HEAD_ITEMS, ...(plans ? [PLANS_ITEM] : []), DIRECTORY_ITEM, ...(admin ? [ADMIN_ITEM] : []), CHANGES_ITEM];
}

const UNREAD_SECTIONS: ReadonlySet<NavKey> = new Set<SeenSection>(SEEN_SECTIONS);

/** Whether a nav item shows its "new items" dot: only the tracked sections can. */
export function hasUnread(key: NavKey, unread: UnreadFlags): boolean {
  return UNREAD_SECTIONS.has(key) && unread[key as SeenSection];
}

/** The mobile tab bar keeps the first four; the rest go in the More sheet. */
export function mobileTabs(items: readonly NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  return { tabs: items.slice(0, MOBILE_TAB_COUNT), more: items.slice(MOBILE_TAB_COUNT) };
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
