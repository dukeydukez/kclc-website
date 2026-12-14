import { Avatar } from "@/components/portal/Avatar";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { OffboardScreen } from "@/components/portal/admin/OffboardScreen";
import { loadOffboard } from "@/lib/portal/admin/offboard-load";

export const dynamic = "force-dynamic";

export default async function OffboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const load = await loadOffboard(id);
  const person = load.kind === "ok" ? load.data.person : null;
  return (
    <AdminFrame
      title={person?.fullName ? `Offboard ${person.fullName}` : "Offboard"}
      current="/portal/admin/people"
      load={load}
      leading={person ? <Avatar name={person.fullName} src={person.avatarUrl} size="lg" /> : undefined}
    >
      {load.kind === "ok" ? <OffboardScreen data={load.data} /> : null}
    </AdminFrame>
  );
}
