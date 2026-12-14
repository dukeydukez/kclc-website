import { notFound } from "next/navigation";
import { Avatar } from "@/components/portal/Avatar";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { OffboardScreen } from "@/components/portal/admin/OffboardScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { type OffboardPreviewState, previewOffboard } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=confirm (default), done, retry, unknown or clear.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const STATES: OffboardPreviewState[] = ["confirm", "done", "retry", "unknown", "clear"];

export default async function OffboardPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const raw = (await searchParams).state;
  const state = STATES.find((s) => s === raw) ?? "confirm";
  const data = previewOffboard(state);
  const person = data.person;
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame
        title="Offboard Jordan Clarke"
        current="/portal/admin/people"
        load={{ kind: "ok" }}
        leading={person ? <Avatar name={person.fullName} src={person.avatarUrl} size="lg" /> : undefined}
      >
        <OffboardScreen data={data} preview />
      </AdminFrame>
    </PortalShell>
  );
}
