import { notFound } from "next/navigation";
import { AccountScreen } from "@/components/portal/account/AccountScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import type { AccountView } from "@/lib/portal/account/load";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { ACCOUNT_ALERT_STATES, previewAlertState, previewPushSettings } from "@/app/portal/preview/fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?digest=off shows the weekly digest box unticked. ?avatar=none shows no
// picture; ?state=crop opens the picture's crop step on a placeholder. The
// forms run in preview mode: saving, removing or creating a calendar link
// calls no server action.
// ?feed=on shows an existing calendar link, so the Include birthdays switch is live.
// ?about=none shows an unanswered About you section.
// ?alerts=ready | subscribed | denied | guide | update | unsupported | lost shows the Alerts section in that state.
// ?online=off starts the Online status switch off; ?onlinestate=saved | error | pending freezes it for review.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** A non-photographic placeholder picture: brand shapes, never a face. */
const PLACEHOLDER_PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#131537"/><circle cx="48" cy="40" r="20" fill="#E8B820"/><path d="M14 96 48 62l34 34z" fill="#6B2640"/></svg>',
)}`;

function previewAccount(digest: boolean, avatar: boolean, showOnline: boolean, feed: boolean, about: boolean, alerts: boolean): AccountView {
  return {
    email: "keisha.campbell-richards@example.test",
    churchRole: PREVIEW_VIEWER.isAdmin ? "admin" : "leadership",
    mfaRequiredFrom: "2027-03-01",
    hasTotp: true,
    avatarUrl: avatar ? PLACEHOLDER_PICTURE : null,
    hasPicture: avatar,
    showOnline,
    profile: {
      fullName: PREVIEW_VIEWER.fullName,
      phone: "416-555-0142",
      roleTitle: PREVIEW_VIEWER.roleTitle,
      directoryShowEmail: true,
      directoryShowPhone: true,
      emailAnnouncements: true,
      emailDigest: digest,
    },
    feed: { exists: feed, ministryIds: [], includeBirthdays: false },
    details: about
      ? { preferredName: "Keisha", month: 3, day: 4, year: null, answered: true }
      : { preferredName: null, month: null, day: null, year: null, answered: false },
    ministries: [
      { id: "preview-youth", name: "Youth" },
      { id: "preview-worship", name: "Worship" },
    ],
    alerts: alerts ? previewPushSettings(PREVIEW_VIEWER.isAdmin) : null,
  };
}

export default async function AccountPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const digest = params.digest !== "off";
  const avatar = params.avatar !== "none";
  const showOnline = params.online !== "off";
  const feed = params.feed === "on";
  const about = params.about !== "none";
  const state = params.onlinestate;
  const previewAlerts = previewAlertState(ACCOUNT_ALERT_STATES, params.alerts);
  const previewOnline = state === "saved" || state === "error" || state === "pending" ? state : undefined;
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/account">
      <AccountScreen
        loaded={{ kind: "ok", view: previewAccount(digest, avatar, showOnline, feed, about, previewAlerts !== undefined) }}
        preview
        previewCrop={params.state === "crop"}
        previewOnline={previewOnline}
        previewAlerts={previewAlerts}
      />
    </PortalShell>
  );
}
