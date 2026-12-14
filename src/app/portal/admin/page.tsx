import { redirect } from "next/navigation";
import { Avatar } from "@/components/portal/Avatar";
import { AdminFrame, CONTENT_ADMIN_HOME, Empty } from "@/components/portal/admin/AdminFrame";
import { ApproveForm } from "@/components/portal/admin/ApproveForm";
import { formatStamp } from "@/components/portal/admin/format";
import { loadQueue } from "@/lib/portal/admin/load";
import { unbreakableName } from "@/lib/portal/names";

export const dynamic = "force-dynamic";

export default async function ApprovalQueuePage() {
  const load = await loadQueue();
  // The Admin tab lands here. A content admin can't approve anyone, so send them to a tab they can use.
  if (load.kind === "forbidden" && load.superOnly) redirect(CONTENT_ADMIN_HOME);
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
                  <div className="flex items-center gap-3 sm:col-span-2">
                    <Avatar name={p.fullName} src={p.avatarUrl} size="sm" />
                    <p className="min-w-0 font-[family-name:var(--font-display)] text-xl text-navy">{unbreakableName(p.fullName) || "No name given"}</p>
                  </div>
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
