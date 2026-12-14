import { notFound } from "next/navigation";
import { AccountScreen } from "@/components/portal/account/AccountScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import type { AccountView } from "@/lib/portal/account/load";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?digest=off shows the weekly digest box unticked. The forms run in preview
// mode: saving or creating a calendar link calls no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function previewAccount(digest: boolean): AccountView {
  return {
    email: "keisha.campbell-richards@example.test",
    churchRole: PREVIEW_VIEWER.isAdmin ? "admin" : "leadership",
    mfaRequiredFrom: "2027-03-01",
    hasTotp: true,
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
  const digest = (await searchParams).digest !== "off";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/account">
      <AccountScreen loaded={{ kind: "ok", view: previewAccount(digest) }} preview />
    </PortalShell>
  );
}
