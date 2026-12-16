// Fixture rows for the dev-only preview. Run through the same buildHome as the real page.
import { CHANGES } from "@/lib/portal/changes/entries";
import { type HomeData, type HomeRaw, buildHome } from "@/lib/portal/home/select";
import type { PushContext } from "@/lib/portal/push/context";
import type { PushSettings } from "@/lib/portal/push/load";
import { PREVIEW_VIEWER } from "./viewer";

/**
 * Placeholder pictures for preview avatars: hand-drawn abstract shapes in KCLC
 * colours (public/portal-preview/avatars), never a photo and never a face.
 */
export const PREVIEW_AVATARS = {
  arches: "/portal-preview/avatars/arches.svg",
  rays: "/portal-preview/avatars/rays.svg",
  weave: "/portal-preview/avatars/weave.svg",
  dots: "/portal-preview/avatars/dots.svg",
} as const;

/** Monday, January 4, 2027, 10:00 AM in Toronto. */
export const PREVIEW_NOW = new Date("2027-01-04T15:00:00Z");

const ev = (id: string, title: string, start: string, end: string, extra: Partial<HomeRaw["events"][number]> = {}) => ({
  id,
  title,
  starts_at: start,
  ends_at: end,
  all_day: false,
  recurrence: "none" as const,
  recurrence_until: null,
  status: "confirmed" as const,
  visibility: "staff" as const,
  ministry_id: null,
  support_teams: [],
  priority: null,
  ...extra,
});

const FULL: HomeRaw = {
  ministries: [
    { id: "youth", name: "Youth" },
    { id: "worship", name: "Worship" },
    { id: "outreach", name: "Outreach" },
    { id: "children", name: "Children" },
  ],
  events: [
    ev("prayer", "Tuesday prayer meeting", "2026-09-02T00:00:00Z", "2026-09-02T01:30:00Z", { recurrence: "weekly", priority: "growth" }),
    ev("rehearsal", "Worship team rehearsal", "2027-01-08T00:00:00Z", "2027-01-08T02:00:00Z", { ministry_id: "worship" }),
    ev("sunday", "Sunday service: Consecration Sunday", "2027-01-10T14:45:00Z", "2027-01-10T17:00:00Z"),
    ev("games", "Youth games night", "2027-01-09T23:00:00Z", "2027-01-10T01:30:00Z", { ministry_id: "youth", status: "proposed", priority: "growth" }),
    ev("pantry", "Food bank sorting", "2027-01-09T15:00:00Z", "2027-01-09T18:00:00Z", { ministry_id: "outreach", status: "proposed", priority: "impact" }),
    ev("declined", "Declined event", "2027-01-06T00:00:00Z", "2027-01-06T01:00:00Z", { status: "declined" }),
  ],
  churchPosts: [
    { id: "c1", title: "21 days of consecration begin Sunday", body: "We start the year with **prayer and fasting**. Daily guides are in the [2027 Vision folder](/portal/files).", ministry_id: null, created_at: "2027-01-03T16:00:00Z" },
    { id: "c2", title: "Thank you for Watch Night", body: "Thank you to everyone who served and prayed into 2027 with us. Photos are in Brand & Media.", ministry_id: null, created_at: "2027-01-01T18:00:00Z" },
    { id: "c3", title: "Office hours over the holidays", body: "The church office reopens Tuesday, January 5.", ministry_id: null, created_at: "2026-12-22T15:00:00Z" },
  ],
  ministryPosts: [
    { id: "m1", title: "Choir rehearsal moves to Thursdays", body: "Starting this week we rehearse Thursdays at 7:00 PM in the main church area.", ministry_id: "worship", created_at: "2027-01-03T20:00:00Z" },
    { id: "m2", title: "Games night needs four staff on Saturday", body: "We need four staff to help with snacks and supervision on Saturday.", ministry_id: "youth", created_at: "2027-01-02T22:00:00Z" },
    { id: "m3", title: "Food bank partners for 2027", body: "Two new partners join us this year. Sorting shifts are on the calendar.", ministry_id: "outreach", created_at: "2027-01-02T15:00:00Z" },
    { id: "m4", title: "Children’s church curriculum is in", body: "The January lessons follow the Consecration theme.", ministry_id: "children", created_at: "2026-12-30T17:00:00Z" },
  ],
  // The four 2027 blackout Sundays, as seeded (all-staff meetings, is_blackout = true).
  keyDates: [
    { id: "k1", date: "2027-01-31", label: "All-staff meeting (proposed)", is_blackout: true },
    { id: "k2", date: "2027-04-25", label: "All-staff meeting (proposed)", is_blackout: true },
    { id: "k3", date: "2027-07-25", label: "All-staff meeting (proposed)", is_blackout: true },
    { id: "k4", date: "2027-10-31", label: "All-staff meeting (proposed)", is_blackout: true },
  ],
  brandFolderId: "preview-brand-folder",
  fullName: PREVIEW_VIEWER.fullName,
  whatsNew: {
    items: [
      { section: "calendar", id: "preview-e1", title: "Worship team rehearsal", createdAt: new Date("2027-01-04T14:12:00Z"), href: "/portal/calendar/preview-e1" },
      { section: "updates", id: "preview-p1", title: "Watch Night recap", createdAt: new Date("2027-01-02T15:00:00Z"), href: "/portal/updates#post-preview-p1" },
      { section: "forum", id: "preview-t1", title: "Parking after service", createdAt: new Date("2027-01-01T15:00:00Z"), href: "/portal/forum/preview-t1" },
    ],
    more: 4,
    moreBySection: { updates: 2, calendar: 0, forum: 2 },
    latestChange: { title: CHANGES[0].title },
  },
};

const EMPTY: HomeRaw = { ministries: [], events: [], churchPosts: [], ministryPosts: [], keyDates: [], brandFolderId: null, fullName: null };

/** How the "New since your last visit" card looks: seven items with "and 4 more" (default), three items, only the Portal line, or all caught up. */
export type WhatsNewState = "overflow" | "items" | "caught-up" | "portal";

const whatsNewFor = (state: WhatsNewState): NonNullable<HomeRaw["whatsNew"]> =>
  state === "caught-up" ? { items: [], more: 0 } : state === "portal" ? { items: [], more: 0, latestChange: FULL.whatsNew!.latestChange } : state === "items" ? { ...FULL.whatsNew!, more: 0, moreBySection: undefined } : FULL.whatsNew!;

/** A writer in Youth and Prayer (Prayer has a saved draft), for the "2027 plan" card (shown only once plans open to staff). */
const PLAN_CARD: Pick<HomeRaw, "myPlans" | "planDates"> = {
  myPlans: [
    { ministryId: "10000000-0000-4000-8000-000000000001", name: "Youth", round: "initial", reviewState: "revising" },
    { ministryId: "10000000-0000-4000-8000-000000000005", name: "Prayer", round: "not_started", reviewState: "draft", draftSaved: true },
  ],
  planDates: { initial_due: "2027-01-11", revised_due: "2027-02-01", board_signoff: "2027-03-07" },
};

/** Who has a birthday on the full home's day (January 4): nobody, two colleagues, or the viewer and one colleague. */
export type BirthdayState = "none" | "others" | "mine";

const bday = (id: string, fullName: string, preferredName: string | null) => ({ id, fullName, preferredName, month: 1, day: 4 });

function birthdaysFor(state: BirthdayState): Pick<HomeRaw, "birthdays" | "viewerId"> {
  if (state === "none") return {};
  const others = [bday("p-sam", "Samuel Osei", null), bday("p-grace", "Grace Adeyemi-Williamson", "Sis. Grace")];
  return {
    viewerId: PREVIEW_VIEWER.id,
    birthdays: state === "mine" ? [bday(PREVIEW_VIEWER.id, PREVIEW_VIEWER.fullName, null), others[0]] : others,
  };
}

/**
 * "full" (January 4, 2027, 10 AM, every section filled) or "empty" (December 14, 2026, 7 PM, what RLS-empty looks like).
 * `whatsNew` only varies the "New since your last visit" card on the full home. `plan` adds the "2027 plan" card.
 * `birthdays` adds the birthday shout-out to the full home.
 */
export function previewHome(
  state: "full" | "empty",
  whatsNew: WhatsNewState = "overflow",
  plan = false,
  birthdays: BirthdayState = "none",
): HomeData {
  return state === "empty"
    ? buildHome({ ...EMPTY, ...(plan ? PLAN_CARD : {}) }, new Date("2026-12-15T00:00:00Z"))
    : buildHome({ ...FULL, whatsNew: whatsNewFor(whatsNew), ...(plan ? PLAN_CARD : {}), ...birthdaysFor(birthdays) }, PREVIEW_NOW);
}

/** ?alerts= on the Account preview, mapped to the Alerts section's states. */
export const ACCOUNT_ALERT_STATES = {
  ready: "ready",
  subscribed: "subscribed",
  denied: "denied",
  guide: "ios-add-to-home-screen",
  update: "ios-needs-update",
  unsupported: "unsupported",
  lost: "lost",
} as const satisfies Record<string, PushContext>;

/** ?alerts= on the Home preview: the opt-in card or the iPhone guide. */
export const HOME_ALERT_STATES = {
  card: "ready",
  guide: "ios-add-to-home-screen",
  lost: "lost",
} as const satisfies Record<string, PushContext>;

export function previewAlertState<T extends Record<string, PushContext>>(states: T, value: unknown): PushContext | undefined {
  return typeof value === "string" && Object.hasOwn(states, value) ? states[value as keyof T] : undefined;
}

/** The Alerts section's data for the Account preview: two devices, the first marked as this one. */
export function previewPushSettings(isSuperAdmin: boolean): PushSettings {
  return {
    kind: "ok",
    enabled: true,
    prefs: { updates: true, forum_replies: true, event_decisions: true, plan_reviews: false, admin_signups: true, birthdays: false },
    devices: [
      { id: "preview-device-iphone", label: "iPhone", createdAt: "2026-12-01T15:00:00Z", lastSeenAt: "2027-01-04T14:30:00Z" },
      { id: "preview-device-mac", label: "Mac", createdAt: "2026-11-20T15:00:00Z", lastSeenAt: "2026-12-30T18:00:00Z" },
    ],
    isSuperAdmin,
    vapidKey: null,
  };
}
