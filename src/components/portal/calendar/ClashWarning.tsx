import Link from "next/link";
import { EVENT_LINK } from "./EventList";

type Group = { eventId: string; title: string; count: number; first: string };

const FIRST_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Toronto",
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** "Clashes with Youth Night, 12 dates", one line per event. Advisory: the approver decides. */
export function ClashWarning({
  groups,
  incomplete,
  linkEvents = true,
  id,
  audience = "proposer",
}: {
  groups: Group[];
  incomplete: boolean;
  linkEvents?: boolean;
  id?: string;
  /** The proposer can still submit; the approver is told what approving means. */
  audience?: "proposer" | "approver";
}) {
  if (groups.length === 0 && !incomplete) return null;
  return (
    <div id={id} className="rounded-md border border-gold bg-gold/10 px-4 py-3 text-sm text-navy">
      {groups.length > 0 ? (
        <>
          <p className="font-semibold">The main church area is already booked</p>
          <ul className="mt-1 space-y-1">
            {groups.map((g) => (
              <li key={g.eventId}>
                Clashes with{" "}
                {linkEvents ? (
                  <Link href={`/portal/calendar/${g.eventId}`} className={EVENT_LINK}>
                    {g.title}
                  </Link>
                ) : (
                  <span className="font-semibold">{g.title}</span>
                )}
                , {g.count === 1 ? `on ${FIRST_DATE.format(new Date(g.first))}` : `${g.count} dates from ${FIRST_DATE.format(new Date(g.first))}`}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-subtext">
            {audience === "proposer"
              ? "You can still submit. Confirmed events keep the room, and leadership decides."
              : "Confirmed events keep the room. Approving this one books it alongside them."}
          </p>
        </>
      ) : null}
      {incomplete ? (
        <p className={groups.length > 0 ? "mt-2" : ""}>
          We couldn’t check every date for clashes. Leadership will check the room by hand.
        </p>
      ) : null}
    </div>
  );
}
