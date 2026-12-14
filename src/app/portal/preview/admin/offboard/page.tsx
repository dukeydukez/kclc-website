import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { OffboardScreen } from "@/components/portal/admin/OffboardScreen";
import { PortalShell } from "@/components/portal/PortalShell";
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
  return (
    <PortalShell isAdmin currentPath="/portal/admin">
      <AdminFrame title="Offboard Marsha Brown" current="/portal/admin/people" load={{ kind: "ok" }}>
        <OffboardScreen data={previewOffboard(state)} />
      </AdminFrame>
    </PortalShell>
  );
}
