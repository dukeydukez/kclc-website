import { notFound } from "next/navigation";
import { DirectoryScreen } from "@/components/portal/directory/DirectoryScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { CONTACT_LIMIT_MESSAGE } from "@/lib/portal/directory/schema";
import { previewDirectory } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=empty | contact (form open) | limit (form open, rate-limit message) | sent.
// Submitting the form here never calls the server; it shows the limit message.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function contactState(state: unknown) {
  if (state === "contact") return { openFor: "p-ada", contact: {} };
  if (state === "limit") return { openFor: "p-ada", contact: { error: CONTACT_LIMIT_MESSAGE } };
  if (state === "sent") return { openFor: "p-ada", contact: { done: "Message sent. Their reply will come to your email." } };
  return { contact: {} };
}

export default async function DirectoryPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { state } = await searchParams;
  return (
    <PortalShell isAdmin={false} currentPath="/portal/directory">
      <DirectoryScreen data={previewDirectory(state === "empty")} preview={contactState(state)} />
    </PortalShell>
  );
}
