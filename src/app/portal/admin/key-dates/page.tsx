import { AdminFrame, Panel } from "@/components/portal/admin/AdminFrame";
import { KeyDateRow } from "@/components/portal/admin/KeyDateEditor";
import { loadKeyDates } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

export default async function KeyDatesPage() {
  const load = await loadKeyDates();
  return (
    <AdminFrame title="Key dates" current="/portal/admin/key-dates" load={load}>
      {load.kind === "ok" ? (
        <Panel title="Church calendar key dates">
          <p className="mb-3 text-sm text-subtext">
            Tick "No events" to block new events on that day. The calendar names the key date when it refuses one.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <caption className="sr-only">Key dates and blackout days</caption>
              <thead className="text-xs uppercase tracking-wide text-burgundy">
                <tr>
                  <th scope="col" className="pb-2 pr-3">Date</th>
                  <th scope="col" className="pb-2 pr-3">Label</th>
                  <th scope="col" className="pb-2 pr-3">Blackout</th>
                  <th scope="col" className="pb-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                <KeyDateRow />
                {load.data.map((d) => (
                  <KeyDateRow key={d.id} entry={d} />
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}
    </AdminFrame>
  );
}
