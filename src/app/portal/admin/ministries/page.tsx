import { ActionButton } from "@/components/portal/admin/ActionButton";
import { AdminFrame, Empty, Panel } from "@/components/portal/admin/AdminFrame";
import { MinistryForm } from "@/components/portal/admin/MinistryForm";
import { MinistryMembers } from "@/components/portal/admin/MinistryMembers";
import { setMinistryArchived } from "@/lib/portal/admin/content-actions";
import { loadMinistries } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

export default async function MinistriesPage() {
  const load = await loadMinistries();
  return (
    <AdminFrame title="Ministries" current="/portal/admin/ministries" load={load}>
      {load.kind === "ok" ? (
        <>
          <Panel title="Add a ministry">
            <MinistryForm />
          </Panel>
          {load.data.ministries.length === 0 ? <Empty>No ministries yet.</Empty> : null}
          {load.data.ministries.map((m) => (
            <div key={m.id} id={`ministry-${m.id}`} className="scroll-mt-6">
              <Panel title={m.archived ? `${m.name} (archived)` : m.name}>
                {!m.archived && !m.members.some((x) => x.role === "lead") ? (
                  <p className="mb-4 inline-block rounded border border-burgundy/30 bg-burgundy/5 px-2 py-0.5 text-xs font-semibold text-burgundy">
                    No lead
                  </p>
                ) : null}
                <details className="mb-4">
                  <summary className="cursor-pointer text-sm font-semibold text-burgundy">Edit details</summary>
                  <div className="mt-3">
                    <MinistryForm ministry={m} />
                  </div>
                </details>
                <MinistryMembers ministry={m} people={load.data.people} />
                <div className="mt-4 border-t border-silver pt-4">
                  <ActionButton
                    label={m.archived ? "Restore ministry" : "Archive ministry"}
                    tone={m.archived ? "plain" : "danger"}
                    confirm={m.archived ? undefined : `Archive ${m.name}? It drops out of menus, but its posts, files and members stay.`}
                    action={setMinistryArchived.bind(null, m.id, !m.archived)}
                  />
                </div>
              </Panel>
            </div>
          ))}
        </>
      ) : null}
    </AdminFrame>
  );
}
