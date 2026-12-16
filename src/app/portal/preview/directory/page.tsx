import { notFound } from "next/navigation";
import { DirectoryScreen } from "@/components/portal/directory/DirectoryScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { CONTACT_LIMIT_MESSAGE } from "@/lib/portal/directory/schema";
import { PREVIEW_CONTACT, previewDirectory } from "./fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { previewDate } from "@/app/portal/preview/date";
import { PreviewOnline } from "../PreviewOnline";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=empty | contact (form open) | limit (form open, rate-limit message) | sent.
// ?date=2027-03-15 renders the theme line as of that day.
// ?online=p-marcus,p-bo puts the green dot on those people.
// ?years=1 adds birth years to the birthday lines, as a super admin sees them.
// ?onlineonly=1 starts the admin "Online now" filter on (the real route reads ?online=1).
// Submitting the form here never calls the server; it shows the limit message.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function contactState(state: unknown) {
  if (state === "contact") return { openFor: PREVIEW_CONTACT, contact: {} };
  if (state === "limit") return { openFor: PREVIEW_CONTACT, contact: { error: CONTACT_LIMIT_MESSAGE } };
  if (state === "sent") return { openFor: PREVIEW_CONTACT, contact: { done: "Message sent. Their reply will come to your email." } };
  return { contact: {} };
}

export default async function DirectoryPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { state, date, online, onlineonly, years } = await searchParams;
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/directory">
      <PreviewOnline online={online}>
        <DirectoryScreen data={previewDirectory(state === "empty", years === "1")} initialOnlineOnly={onlineonly === "1"} onlineParam="onlineonly" preview={{ ...contactState(state), themeDate: previewDate(date) }} />
      </PreviewOnline>
    </PortalShell>
  );
}
