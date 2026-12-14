import type { PersonEntry } from "@/lib/portal/admin/load";
import { Empty } from "./AdminFrame";
import { PersonRow } from "./PersonRow";

/**
 * The People table: everyone past the queue, with their picture, role,
 * ministries and account actions. Below xl each row stacks into a card with
 * its own labels, so a phone never scrolls sideways; from xl it's a table.
 */
export function PeopleScreen({ people, selfId, preview = false }: { people: PersonEntry[]; selfId: string; preview?: boolean }) {
  if (people.length === 0) return <Empty>No approved, suspended or declined people yet.</Empty>;
  return (
    <div className="rounded-lg bg-white p-4 shadow-sm xl:overflow-x-auto">
      <table className="block w-full text-left xl:table">
        <caption className="sr-only">Portal accounts with role, ministries and two-step sign-in</caption>
        <thead className="hidden text-xs uppercase tracking-wide text-burgundy xl:table-header-group">
          <tr>
            <th scope="col" className="pb-2 pr-4">Name</th>
            <th scope="col" className="pb-2 pr-4">Status</th>
            <th scope="col" className="pb-2 pr-4">Church role</th>
            <th scope="col" className="pb-2 pr-4">Ministries</th>
            <th scope="col" className="pb-2 pr-4">Two-step sign-in</th>
            <th scope="col" className="pb-2">Account</th>
          </tr>
        </thead>
        <tbody className="block xl:table-row-group">
          {people.map((p) => (
            <PersonRow key={p.id} person={p} isSelf={p.id === selfId} preview={preview} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
