import Link from "next/link";
import type { OffboardPageData } from "@/lib/portal/admin/offboard-load";
import { AvatarEditor } from "../account/AvatarEditor";
import { Empty, Panel } from "./AdminFrame";
import { OffboardChecklist } from "./OffboardChecklist";
import { OffboardForm } from "./OffboardForm";
import { formatStamp } from "./format";

const BACK =
  "inline-flex min-h-11 items-center text-sm text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** The confirm step, and afterwards the handover checklist, for one person, plus their picture. */
export function OffboardScreen({ data, preview = false }: { data: OffboardPageData; preview?: boolean }) {
  const { person, checklist } = data;
  const back = (
    <Link href="/portal/admin/people" className={BACK}>
      Back to People
    </Link>
  );
  if (!person) return <><Empty>We couldn’t find that person.</Empty>{back}</>;
  if (data.isSelf) return <><Empty>You can’t offboard yourself. Ask another admin.</Empty>{back}</>;

  const suspendedSince = checklist !== null && person.status === "suspended";
  // A failed or unrecorded sign-in block offers the ban-only retry.
  const showForm = !suspendedSince || checklist?.banned !== true;

  return (
    <>
      {checklist ? (
        <Panel title="Handover checklist">
          <p className="mb-4 text-sm text-subtext">Offboarded {formatStamp(checklist.at)}.</p>
          <OffboardChecklist name={person.fullName} summary={checklist.summary} names={checklist.names} banned={checklist.banned} />
        </Panel>
      ) : null}

      {showForm ? (
        <Panel title={suspendedSince ? "Run it again" : "Before you offboard"}>
          {suspendedSince ? null : (
            <div className="mb-6 grid gap-6 md:grid-cols-2">
              <section>
                <h3 className="mb-2 text-sm font-semibold text-navy">Ministries they’ll be removed from</h3>
                {data.memberships.length === 0 ? (
                  <Empty>None.</Empty>
                ) : (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-darktext">
                    {data.memberships.map((m) => (
                      <li key={m.ministryId}>{m.name}{m.role === "lead" ? " (lead)" : ""}</li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h3 className="mb-2 text-sm font-semibold text-navy">Upcoming events they own</h3>
                {data.events.length === 0 ? (
                  <Empty>None.</Empty>
                ) : (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-darktext">
                    {data.events.map((e) => (
                      <li key={e.id}>{e.title} <span className="text-subtext">({formatStamp(e.startsAt)})</span></li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
          <OffboardForm person={person} successors={data.successors} again={suspendedSince} preview={preview} />
        </Panel>
      ) : null}

      <Panel title="Profile picture">
        <AvatarEditor mode="admin" profileId={person.id} name={person.fullName} current={person.avatarUrl} preview={preview} />
      </Panel>
      {back}
    </>
  );
}
