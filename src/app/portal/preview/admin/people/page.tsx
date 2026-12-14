import { notFound } from "next/navigation";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { PeopleScreen } from "@/components/portal/admin/PeopleScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_PEOPLE } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// The cast lives in ./fixtures. ?state=empty shows nobody. The controls run in preview mode and call no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PeoplePreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const empty = (await searchParams).state === "empty";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title="People" current="/portal/admin/people" load={{ kind: "ok" }}>
        <PeopleScreen people={empty ? [] : PREVIEW_PEOPLE} selfId={PREVIEW_VIEWER.id} preview />
      </AdminFrame>
    </PortalShell>
  );
}
