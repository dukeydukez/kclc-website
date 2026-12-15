import { notFound } from "next/navigation";
import { AccountScreen } from "@/components/portal/account/AccountScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import type { AccountView } from "@/lib/portal/account/load";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?digest=off shows the weekly digest box unticked. ?avatar=none shows no
// picture; ?state=crop opens the picture's crop step on a placeholder. The
// forms run in preview mode: saving, removing or creating a calendar link
// calls no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** A non-photographic placeholder picture: brand shapes, never a face. */
const PLACEHOLDER_PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#131537"/><circle cx="48" cy="40" r="20" fill="#E8B820"/><path d="M14 96 48 62l34 34z" fill="#6B2640"/></svg>',
)}`;

function previewAccount(digest: boolean, avatar: boolean): AccountView {
  return {
    email: "keisha.campbell-richards@example.test",
    churchRole: PREVIEW_VIEWER.isAdmin ? "admin" : "leadership",
    mfaRequiredFrom: "2027-03-01",
    hasTotp: true,
    avatarUrl: avatar ? PLACEHOLDER_PICTURE : null,
    hasPicture: avatar,
    showOnline: true,
    profile: {
      fullName: PREVIEW_VIEWER.fullName,
      phone: "416-555-0142",
      roleTitle: PREVIEW_VIEWER.roleTitle,
      directoryShowEmail: true,
      directoryShowPhone: true,
      emailAnnouncements: true,
      emailDigest: digest,
    },
    feed: { exists: false, ministryIds: [] },
    ministries: [
      { id: "preview-youth", name: "Youth" },
      { id: "preview-worship", name: "Worship" },
    ],
  };
}

export default async function AccountPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const digest = params.digest !== "off";
  const avatar = params.avatar !== "none";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/account">
      <AccountScreen loaded={{ kind: "ok", view: previewAccount(digest, avatar) }} preview previewCrop={params.state === "crop"} />
    </PortalShell>
  );
}
