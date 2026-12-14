import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { PersonScreen } from "@/components/portal/admin/PersonScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import type { PersonPageData } from "@/lib/portal/admin/person-load";
import { PREVIEW_AVATARS } from "@/app/portal/preview/fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { Avatar } from "@/components/portal/Avatar";
import { unbreakableName } from "@/lib/portal/names";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=picture (default) shows a placeholder picture, none shows no picture,
// broken shows a stored picture whose link didn't sign, missing shows an
// unknown person. The editor runs in preview mode and calls no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const JORDAN = "33333333-3333-4333-8333-333333333333";

function previewPerson(state: string | undefined): PersonPageData {
  if (state === "missing") return { person: null, isSelf: false };
  const avatarUrl = state === "none" || state === "broken" ? null : PREVIEW_AVATARS.weave;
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
      <AdminFrame
        title={unbreakableName(data.person?.fullName ?? "") || "Person"}
        current="/portal/admin/people"
        load={{ kind: "ok" }}
        leading={data.person ? <Avatar name={data.person.fullName} src={data.person.avatarUrl} size="lg" /> : undefined}
      >
        <PersonScreen data={data} preview />
      </AdminFrame>
    </PortalShell>
  );
}
