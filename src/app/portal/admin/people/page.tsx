import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { PeopleScreen } from "@/components/portal/admin/PeopleScreen";
import { loadPeople } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

export default async function PeoplePage() {
  const load = await loadPeople();
  return (
    <AdminFrame title="People" current="/portal/admin/people" load={load}>
      {load.kind === "ok" ? <PeopleScreen people={load.data.people} selfId={load.data.selfId} canViewAs={load.superAdmin} /> : null}
    </AdminFrame>
  );
}
