import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { PersonScreen } from "@/components/portal/admin/PersonScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import type { PersonPageData } from "@/lib/portal/admin/person-load";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=picture (default) shows a placeholder picture, none shows no picture,
// broken shows a stored picture whose link didn't sign, missing shows an
// unknown person. The editor runs in preview mode and calls no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const JORDAN = "33333333-3333-4333-8333-333333333333";

/** A non-photographic placeholder picture: brand shapes, never a face. */
const PLACEHOLDER_PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#6B2640"/><circle cx="48" cy="40" r="20" fill="#E8B820"/><path d="M14 96 48 62l34 34z" fill="#131537"/></svg>',
)}`;

function previewPerson(state: string | undefined): PersonPageData {
  if (state === "missing") return { person: null, isSelf: false };
  const avatarUrl = state === "none" || state === "broken" ? null : PLACEHOLDER_PICTURE;
  return {
    person: { id: JORDAN, fullName: "Jordan Clarke", status: "approved", avatarUrl, hasPicture: state !== "none" },
    isSelf: false,
  };
}

export default async function PersonPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const raw = (await searchParams).state;
  const data = previewPerson(typeof raw === "string" ? raw : undefined);
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title={data.person?.fullName ?? "Person"} current="/portal/admin/people" load={{ kind: "ok" }}>
        <PersonScreen data={data} preview />
      </AdminFrame>
    </PortalShell>
  );
}
