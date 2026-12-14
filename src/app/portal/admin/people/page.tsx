import { AdminFrame, Empty } from "@/components/portal/admin/AdminFrame";
import { PersonRow } from "@/components/portal/admin/PersonRow";
import { loadPeople } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

export default async function PeoplePage() {
  const load = await loadPeople();
  return (
    <AdminFrame title="People" current="/portal/admin/people" load={load}>
      {load.kind === "ok" ? (
        load.data.people.length === 0 ? (
          <Empty>No approved, suspended or declined people yet.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-lg bg-white p-4 shadow-sm">
            <table className="w-full min-w-[960px] text-left">
              <caption className="sr-only">Portal accounts with role, ministries and two-step sign-in</caption>
              <thead className="text-xs uppercase tracking-wide text-burgundy">
                <tr>
                  <th scope="col" className="pb-2 pr-4">Name</th>
                  <th scope="col" className="pb-2 pr-4">Status</th>
                  <th scope="col" className="pb-2 pr-4">Church role</th>
                  <th scope="col" className="pb-2 pr-4">Ministries</th>
                  <th scope="col" className="pb-2 pr-4">Two-step sign-in</th>
                  <th scope="col" className="pb-2">Account</th>
                </tr>
              </thead>
              <tbody>
                {load.data.people.map((p) => (
                  <PersonRow key={p.id} person={p} isSelf={p.id === load.data.selfId} />
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
    </AdminFrame>
  );
}
