import Link from "next/link";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import type { MinistryData } from "@/lib/portal/updates/load";
import { FileList } from "../files/FileList";
import { Alert, Badge, ButtonLink, Card, EmptyState, pageClass } from "../ui";
import { PostCard } from "./PostCard";

const LINK =
  "rounded font-semibold text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const keepTimes = (text: string) => text.replace(/ (AM|PM)\b/g, " $1");

type Props = { data?: MinistryData; error?: string; updatesPath: string; filesPath: string };

function Events({ data }: { data: MinistryData }) {
  return (
    <Card id="ministry-events" title="Next 30 days" action={<ButtonLink href="/portal/calendar" variant="quiet">Calendar</ButtonLink>} headerAlign="baseline">
      {data.events.length > 0 ? (
        <ul className="divide-y divide-silver/60">
          {data.events.map((e) => (
            <li key={e.key} className="py-3 first:pt-0 last:pb-0">
              <Link href={`/portal/calendar/${e.eventId}`} className={`inline-flex min-h-11 items-center [overflow-wrap:anywhere] sm:min-h-0 ${LINK}`}>
                {e.title}
              </Link>
              <p className="text-sm text-subtext">{keepTimes(e.when)}</p>
              {e.status === "proposed" ? (
                <div className="mt-1">
                  <Badge tone="burgundy">Proposed</Badge>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing on the calendar in the next 30 days." />
      )}
    </Card>
  );
}

function Files({ data, filesPath }: { data: MinistryData; filesPath: string }) {
  return (
    <Card id="ministry-files" title="Files">
      {data.folders.length === 0 && data.lockedFolders.length === 0 ? <EmptyState title="This ministry has no folders yet." /> : null}
      <div className="space-y-6">
        {data.folders.map((f) => (
          <section key={f.folder.id} aria-labelledby={`folder-${f.folder.id}`}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 id={`folder-${f.folder.id}`} className="font-semibold text-navy [overflow-wrap:anywhere]">
                {f.folder.name}
              </h3>
              <Link href={`${filesPath}/${f.folder.id}`} className={`inline-flex min-h-11 items-center text-sm ${LINK}`}>
                Open folder
              </Link>
            </div>
            {f.files.length > 0 ? (
              <FileList files={f.files.slice(0, 5)} canDelete={f.canDelete} deleteNote={f.deleteNote} />
            ) : (
              <p className="text-sm text-subtext">No files yet.</p>
            )}
          </section>
        ))}
        {data.lockedFolders.map((f) => (
          <section key={f.id} aria-labelledby={`folder-${f.id}`}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 id={`folder-${f.id}`} className="font-semibold text-navy [overflow-wrap:anywhere]">
                {f.name}
              </h3>
              <Link href={`${filesPath}/${f.id}`} prefetch={false} className={`inline-flex min-h-11 items-center text-sm ${LINK}`}>
                Open folder
              </Link>
            </div>
            <p className="text-sm text-subtext">{SENSITIVE_COPY.cardHint}</p>
          </section>
        ))}
      </div>
    </Card>
  );
}

/** A ministry's page: its updates, upcoming events and files. */
export function MinistryScreen({ data, error, updatesPath, filesPath }: Props) {
  return (
    <div className={pageClass()}>
      {error ? <Alert>{error}</Alert> : null}
      {data ? (
        <>
          <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Ministry</p>
              <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy [overflow-wrap:anywhere] sm:text-4xl">
                {data.ministry.name}
              </h1>
              {data.ministry.description ? <p className="mt-2 max-w-[56ch] text-subtext">{data.ministry.description}</p> : null}
            </div>
            {data.canPost ? (
              <ButtonLink href={`${updatesPath}/new?ministry=${data.ministry.slug}`} variant="primary">
                New update
              </ButtonLink>
            ) : null}
          </header>
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <section aria-labelledby="ministry-updates" className="min-w-0">
              <h2 id="ministry-updates" className="mb-4 font-[family-name:var(--font-display)] text-2xl text-navy">
                Updates
              </h2>
              <div className="space-y-5">
                {data.posts.length > 0 ? (
                  data.posts.map((p) => <PostCard key={p.id} post={p} headingLevel={3} showChannel={false} />)
                ) : (
                  <EmptyState title="No updates from this ministry yet." />
                )}
              </div>
            </section>
            <div className="min-w-0">
              <Events data={data} />
            </div>
          </div>
          <div className="mt-6">
            <Files data={data} filesPath={filesPath} />
          </div>
        </>
      ) : null}
    </div>
  );
}
