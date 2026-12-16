import { setMinistryArchived } from "@/lib/portal/admin/content-actions";
import type { MinistryEntry, MinistryOption } from "@/lib/portal/admin/load";
import { ActionButton } from "./ActionButton";
import { Empty, Panel } from "./AdminFrame";
import { MinistryForm } from "./MinistryForm";
import { MinistryMembers } from "./MinistryMembers";

export type MinistriesData = { ministries: MinistryEntry[]; people: MinistryOption[] };

/** The admin Ministries list: add form, then each ministry with a "No lead" badge when it has none. */
export function MinistriesScreen({
  data,
  superAdmin = false,
  preview = false,
}: {
  data: MinistriesData;
  /** Only a super admin changes a sensitive ministry's members. */
  superAdmin?: boolean;
  preview?: boolean;
}) {
  return (
    <>
      <Panel title="Add a ministry">
        <MinistryForm preview={preview} />
      </Panel>
      {data.ministries.length === 0 ? <Empty>No ministries yet.</Empty> : null}
      {data.ministries.map((m) => (
        <div key={m.id} id={`ministry-${m.id}`} className="scroll-mt-6">
          <Panel title={m.archived ? `${m.name} (archived)` : m.name}>
            {!m.archived && !m.members.some((x) => x.role === "lead") ? (
              <p className="mb-4 inline-block rounded border border-burgundy/30 bg-burgundy/5 px-2 py-0.5 text-xs font-semibold text-burgundy">
                No lead
              </p>
            ) : null}
            <details className="group mb-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded text-sm font-semibold text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="inline-block transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none">
                  ▸
                </span>
                Edit details
              </summary>
              <div className="mt-3">
                <MinistryForm ministry={m} preview={preview} />
              </div>
            </details>
            <MinistryMembers ministry={m} people={data.people} superAdmin={superAdmin} preview={preview} />
            <div className="mt-4 border-t border-silver pt-4">
              <ActionButton
                label={m.archived ? "Restore ministry" : "Archive ministry"}
                tone={m.archived ? "plain" : "danger"}
                confirm={m.archived ? undefined : `Archive ${m.name}? It drops out of menus, but its posts, files and members stay.`}
                action={setMinistryArchived.bind(null, m.id, !m.archived)}
                preview={preview}
              />
            </div>
          </Panel>
        </div>
      ))}
    </>
  );
}
