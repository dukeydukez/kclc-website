import { AdminFrame, Empty } from "@/components/portal/admin/AdminFrame";
import { ApproveForm } from "@/components/portal/admin/ApproveForm";
import { formatStamp } from "@/components/portal/admin/format";
import { loadQueue } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

export default async function ApprovalQueuePage() {
  const load = await loadQueue();
  return (
    <AdminFrame title="Approvals" current="/portal/admin" load={load}>
      {load.kind === "ok" ? (
        load.data.queue.length === 0 ? (
          <Empty>Nobody is waiting for approval.</Empty>
        ) : (
          <ol className="space-y-6">
            {load.data.queue.map((p) => (
              <li key={p.id} data-person-id={p.id} className="rounded-lg bg-white p-6 shadow-sm">
                <div className="mb-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <p className="font-[family-name:var(--font-display)] text-xl text-navy sm:col-span-2">{p.fullName || "No name given"}</p>
                  <p><span className="font-semibold text-burgundy">Email:</span> {p.email || "Not available"}</p>
                  <p><span className="font-semibold text-burgundy">Asked:</span> {formatStamp(p.createdAt)}</p>
                  <p><span className="font-semibold text-burgundy">Role or title:</span> {p.roleTitle ?? "Not given"}</p>
                  <p><span className="font-semibold text-burgundy">Ministries they named:</span> {p.requested.length ? p.requested.join(", ") : "None listed"}</p>
                </div>
                <ApproveForm personId={p.id} name={p.fullName || "this person"} ministries={load.data.ministries} />
              </li>
            ))}
          </ol>
        )
      ) : null}
    </AdminFrame>
  );
}
