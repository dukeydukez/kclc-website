import type { PersonEntry } from "@/lib/portal/admin/load";
import { Empty } from "./AdminFrame";
import { PersonCard, PersonRow } from "./PersonRow";

/**
 * Everyone past the queue, with their picture, role, ministries and two-step
 * date. Below xl a list of cards, so a phone never scrolls sideways; from xl a
 * real table. Only one is displayed at a time, so assistive tech meets one.
 * The name opens the person's page, which holds the rarer account actions.
 */
export function PeopleScreen({
  people,
  selfId,
  preview = false,
  canViewAs = false,
}: {
  people: PersonEntry[];
  selfId: string;
  preview?: boolean;
  /** The signed-in admin is a Super Admin: approved rows offer View as. */
  canViewAs?: boolean;
}) {
  if (people.length === 0) return <Empty>No approved, suspended or declined people yet.</Empty>;
  return (
    <>
      <ul role="list" aria-label="People" className="space-y-5 xl:hidden">
        {people.map((p) => (
          <PersonCard key={p.id} person={p} isSelf={p.id === selfId} preview={preview} canViewAs={canViewAs} />
        ))}
      </ul>
      <div className="hidden rounded-lg bg-white p-4 shadow-sm xl:block">
        <table className="w-full text-left">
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
            {people.map((p) => (
              <PersonRow key={p.id} person={p} isSelf={p.id === selfId} preview={preview} canViewAs={canViewAs} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
