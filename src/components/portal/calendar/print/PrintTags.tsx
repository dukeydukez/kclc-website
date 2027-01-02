import type { ExportEvent } from "@/lib/portal/calendar/month-export";

const TAG = "inline-block rounded-sm border px-1 text-[0.625rem] font-semibold uppercase leading-4 tracking-label";
const MARK = "mr-0.5 inline-block rounded-[2px] border border-navy px-0.5 text-[0.85em] font-bold not-italic leading-none text-navy";

/** Words, not colour: "Proposed" in a dashed box, "Leadership only" in a solid one. */
export function PrintTags({ event }: { event: ExportEvent }) {
  if (event.status !== "proposed" && !event.leadershipOnly) return null;
  return (
    <span className="ml-2 inline-flex gap-1 align-middle">
      {event.status === "proposed" ? <span className={`${TAG} border-dashed border-gold-deep text-darktext`}>Proposed</span> : null}
      {event.leadershipOnly ? <span className={`${TAG} border-solid border-navy text-navy`}>Leadership only</span> : null}
    </span>
  );
}

/** The grid's short marks, boxed and explained in its key: P proposed, L leadership only. */
export function GridMarks({ proposed, leadershipOnly }: { proposed: boolean; leadershipOnly: boolean }) {
  return (
    <>
      {proposed ? (
        <abbr title="Proposed" className={`${MARK} border-dashed no-underline`}>
          P
        </abbr>
      ) : null}
      {leadershipOnly ? (
        <abbr title="Leadership only" className={`${MARK} no-underline`}>
          L
        </abbr>
      ) : null}
    </>
  );
}
