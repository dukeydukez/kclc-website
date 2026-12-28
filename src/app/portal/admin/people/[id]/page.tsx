import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { PersonScreen } from "@/components/portal/admin/PersonScreen";
import { loadPerson } from "@/lib/portal/admin/person-load";
import { unbreakableName } from "@/lib/portal/names";

export const dynamic = "force-dynamic";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const load = await loadPerson(id);
  const person = load.kind === "ok" ? load.data.person : null;
  return (
    <AdminFrame
      title={unbreakableName(person?.fullName ?? "") || "Person"}
      current="/portal/admin/people"
      load={load}
    >
      {load.kind === "ok" ? <PersonScreen data={load.data} canViewAs={load.superAdmin} /> : null}
    </AdminFrame>
  );
}
