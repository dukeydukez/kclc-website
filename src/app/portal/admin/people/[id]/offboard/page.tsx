import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { OffboardScreen } from "@/components/portal/admin/OffboardScreen";
import { loadOffboard } from "@/lib/portal/admin/offboard-load";

export const dynamic = "force-dynamic";

export default async function OffboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const load = await loadOffboard(id);
  const name = load.kind === "ok" ? load.data.person?.fullName : undefined;
  return (
    <AdminFrame title={name ? `Offboard ${name}` : "Offboard"} current="/portal/admin/people" load={load}>
      {load.kind === "ok" ? <OffboardScreen data={load.data} /> : null}
    </AdminFrame>
  );
}
