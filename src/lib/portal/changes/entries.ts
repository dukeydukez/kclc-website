import { PLANS_OPEN_TO_STAFF } from "../plans/release";

/**
 * What staff see on the "What’s new in the portal" page.
 *
 * Rule: add an entry in the same commit as any staff-visible change, and set
 * `at` to the time it went live on main (Toronto, with its offset): the first
 * staff-visible commit, not the last fix. Newest first. Entries that
 * share a minute keep the order they are listed in here.
 */
/** `asked: true` marks a change that began as a staff idea. Never add names or credit text. */
export type PortalChange = { at: string; title: string; body: string; href?: string; asked?: true };

/**
 * Written now so switch-over needs no copy work, and listed only while
 * PLANS_OPEN_TO_STAFF is true (Ruling 39: staff keep the Word form until then).
 * `at` is a placeholder: set it to the go-live time in the same commit that
 * flips the flag, so no stale visit can predate it.
 */
export const PLANS_CHANGE: PortalChange = {
  at: "2026-12-15T05:12:00-05:00",
  title: "Write your 2027 plan in the portal",
  body: "Ministry teams can now write their 2027 plan right in the portal, section by section, and see comments from Operations and the pastor. Initial plans are due January 11, 2027.",
  href: "/portal/plans",
};

/** Plan progress on the board. Plans-only, so it shows only while PLANS_OPEN_TO_STAFF is on. Set `at` to go-live. */
export const PLANS_PROGRESS_CHANGE: PortalChange = {
  at: "2026-12-15T10:09:00-05:00",
  title: "See how far each plan has come",
  body: "The Plans page now shows each ministry’s 10 sections as a bar, with each section filled in once it’s done. A plan you’ve saved but not submitted shows as Draft in progress.",
  href: "/portal/plans",
};

/** Every change already live, newest first. */
export const RELEASED: readonly PortalChange[] = [
  {
    // Set to the minute PORTAL_PUSH_ENABLED went on in production, before that deploy.
    at: "2026-12-16T15:30:00-05:00",
    title: "Get alerts on your phone",
    body: "Turn on alerts to hear when a new update goes up, someone replies in a forum thread you’re in, your event is approved or declined, or your ministry plan gets a comment. Alerts wait overnight and during Sunday service, and never show what was written. On an iPhone, add the portal to your Home Screen first.",
    href: "/portal/account",
  },
  {
    // Set to the time this went live, before the deploy, so no stale visit can predate it.
    at: "2026-12-15T09:37:00-05:00",
    title: "Add an event to your own calendar",
    body: "Open any event and tap Google Calendar, or Apple or Outlook, to copy it into your own calendar. For a repeating event on a phone, use Apple or Outlook: Google adds only the first date.",
    href: "/portal/calendar",
  },
  {
    // Same go-live minute as Add to calendar; listed second.
    at: "2026-12-15T09:37:00-05:00",
    title: "See the time at a glance",
    body: "The portal now shows Toronto time: the date and time at the top of the menu on a computer, and the time in the top bar on a phone.",
  },
  {
    // Set to the time this went live, before the deploy, so no stale visit can predate it.
    at: "2026-12-14T20:52:00-05:00",
    title: "Choose whether you show as online",
    body: "Admins can now see who has the portal open. If you’d rather not show, turn off Show me as online in Account.",
    href: "/portal/account#online",
  },
  {
    // Set to the time this went live, before the deploy, so no stale visit can predate it.
    at: "2026-12-14T19:00:00-05:00",
    title: "One page for every portal change",
    body: "This page lists every change to the portal by date. Tap Ask for a feature to start a new thread in Ideas.",
    // Asked Dec 14, 2026 by KCLC staff in the portal build thread, for a place to see portal changes.
    asked: true,
  },
  {
    at: "2026-12-14T17:39:00-05:00",
    title: "React to forum posts",
    body: "Tap a reaction under any forum post or reply to let people know what you think, without writing a whole reply.",
    href: "/portal/forum",
  },
  {
    at: "2026-12-14T17:35:00-05:00",
    title: "Super admins can tidy forum posts",
    body: "Super admins can now edit any thread or reply that hasn’t been removed, for example to fix a typo or a wrong category.",
    href: "/portal/forum",
    // Asked Dec 14, 2026 by KCLC staff in the portal build thread, to tidy a misfiled forum post.
    asked: true,
  },
  {
    at: "2026-12-14T17:32:00-05:00",
    title: "Web addresses in forum posts are clickable",
    body: "When someone pastes a link into a forum post, you can now click it and go straight there.",
    href: "/portal/forum",
    // Asked Dec 14, 2026 by KCLC staff in the portal build thread, after a link in a forum post wasn't clickable.
    asked: true,
  },
  {
    at: "2026-12-14T17:28:00-05:00",
    title: "Image thumbnails and a Photos card on Files",
    body: "Images in Files now show a small preview, and a Photos card at the end of the folders opens the church photo library on Google Drive in a new tab.",
    href: "/portal/files",
  },
  {
    at: "2026-12-14T17:03:00-05:00",
    title: "A Beta badge beside the portal name",
    body: "A small Beta badge now sits beside the portal name, a reminder that we’re still testing and want your feedback.",
  },
  {
    at: "2026-12-14T16:37:00-05:00",
    title: "Search the whole portal",
    body: "Type a word in the search box on Home to find matching updates, events and forum threads in one place.",
    href: "/portal",
  },
  {
    at: "2026-12-14T16:28:00-05:00",
    title: "Search the forum",
    body: "Use the search box at the top of the forum to find a thread by a word in its title or text.",
    href: "/portal/forum",
  },
  {
    at: "2026-12-14T16:18:00-05:00",
    title: "New since your last visit",
    body: "Home now lists what was added to Updates, Calendar and the forum since you last looked, and a dot marks sections with something new.",
    href: "/portal",
  },
  {
    at: "2026-12-14T10:50:00-05:00",
    title: "Follow Kingsway from the sidebar",
    body: "Kingsway’s social media accounts are now a row of icon links in the sidebar, and in the More menu on your phone.",
  },
  {
    at: "2026-12-14T08:51:00-05:00",
    title: "Profile pictures",
    body: "Add a picture to your profile from My account, and it will show beside your name across the portal.",
    href: "/portal/account",
  },
];

/** Newest first; ties keep table order (Array.prototype.sort is stable). */
const newestFirst = (list: readonly PortalChange[]): PortalChange[] =>
  [...list].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

/** Once plans are open, the plans entry takes its place by date among the rest. */
export function changesFor(plansOpen: boolean): readonly PortalChange[] {
  return plansOpen ? newestFirst([PLANS_PROGRESS_CHANGE, PLANS_CHANGE, ...RELEASED]) : RELEASED;
}

export const CHANGES: readonly PortalChange[] = changesFor(PLANS_OPEN_TO_STAFF);
