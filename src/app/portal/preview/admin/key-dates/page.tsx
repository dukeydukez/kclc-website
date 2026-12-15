import { notFound } from "next/navigation";
import { AdminFrame, Panel } from "@/components/portal/admin/AdminFrame";
import { PlanDatesForm } from "@/components/portal/admin/PlanDatesForm";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// The 2027 plan dates block of the Admin key dates page, filled by default;
// ?dates=none clears all three. The form runs in preview mode and calls no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function KeyDatesPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const cleared = (await searchParams).dates === "none";
  const initial = cleared
    ? { initialDue: null, revisedDue: null, boardSignoff: null }
    : { initialDue: "2027-01-11", revisedDue: "2027-02-01", boardSignoff: "2027-03-07" };
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title="Key dates" current="/portal/admin/key-dates" load={{ kind: "ok" }}>
        <Panel title="2027 plan dates">
          <PlanDatesForm initial={initial} preview />
        </Panel>
      </AdminFrame>
    </PortalShell>
  );
}
