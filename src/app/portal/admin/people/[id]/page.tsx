import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { PersonScreen } from "@/components/portal/admin/PersonScreen";
import { loadPerson } from "@/lib/portal/admin/person-load";

export const dynamic = "force-dynamic";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const load = await loadPerson(id);
  const name = load.kind === "ok" ? load.data.person?.fullName : undefined;
  return (
    <AdminFrame title={name || "Person"} current="/portal/admin/people" load={load}>
      {load.kind === "ok" ? <PersonScreen data={load.data} /> : null}
    </AdminFrame>
  );
}
