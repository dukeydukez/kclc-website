import Link from "next/link";
import { PHOTOS_URL } from "@/lib/portal/files/external";
import type { LibraryData } from "@/lib/portal/files/load";
import type { FolderCard } from "@/lib/portal/files/view";
import { ThemeLine } from "../ThemeLine";
import { Alert, Badge, Button, Card, EmptyState, pageClass } from "../ui";
import { SENSITIVE_COPY, keepWhole } from "@/lib/portal/files/sensitive";
import { FileList } from "./FileList";
import { LockMark } from "./LockMark";

const INPUT =
  "min-h-11 w-full min-w-0 rounded border border-line bg-white px-3 py-2 text-darktext focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const CARD_LINK =
  "group flex h-full min-h-28 flex-col justify-between gap-4 rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 hover:ring-navy/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = {
  basePath: string;
  data?: LibraryData;
  error?: string;
  /** The date the theme line reads; the preview passes one to show a 2027 month. */
  themeDate?: Date;
};

/** The library home: search by file name and every folder the person can see. */
export function LibraryScreen({ basePath, data, error, themeDate }: Props) {
  const query = data?.query ?? "";
  return (
    <div className={pageClass()}>
      <header className="mb-6 space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">File library</p>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Files</h1>
          <ThemeLine date={themeDate} className="mt-1" />
          <p className="mt-2 max-w-[56ch] text-subtext">
            Forms, templates, policies and ministry files. Everything here is private to the portal, and every download is a
            short-lived link.
          </p>
        </div>
        <form role="search" action={basePath} method="get" className="flex max-w-xl flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="file-search" className="mb-1 block text-sm font-semibold text-navy">
              Search by file name
            </label>
            <input id="file-search" name="q" type="search" defaultValue={query} maxLength={100} className={INPUT} />
          </div>
          <Button type="submit">Search</Button>
        </form>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {data ? <LibraryBody basePath={basePath} data={data} /> : null}
    </div>
  );
}

function LibraryBody({ basePath, data }: { basePath: string; data: LibraryData }) {
  const folderHref = (id: string) => `${basePath}/${id}`;
  return (
    <div className="space-y-6">
      {data.results ? (
        <Card
          id="results-heading"
          title={`Files matching “${data.query}”`}
          headerAlign="baseline"
          action={
            <Link href={basePath} className="inline-flex min-h-11 items-center rounded px-1 text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-navy">
              Clear search
            </Link>
          }
        >
          {data.results.length > 0 ? (
            <FileList files={data.results} canDelete={false} folderHref={folderHref} />
          ) : (
            <EmptyState title="No files match that name.">Try a shorter word, or open a folder below.</EmptyState>
          )}
        </Card>
      ) : null}
      <FolderGrid folders={data.folders} href={folderHref} searching={data.results !== null} />
    </div>
  );
}

function FolderGrid({ folders, href, searching }: { folders: FolderCard[]; href: (id: string) => string; searching: boolean }) {
  if (folders.length === 0 && searching) return null;
  return (
    <section aria-labelledby="folders-heading">
      <h2 id="folders-heading" className="mb-3 font-[family-name:var(--font-display)] text-2xl text-navy">
        {searching ? "Matching folders" : "Folders"}
      </h2>
      {folders.length === 0 ? (
        <div className="mb-4">
          <EmptyState title="No folders yet.">An admin adds folders from the Admin area.</EmptyState>
        </div>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {folders.map((f) => (
          <li key={f.id} className="min-w-0">
            {/* A sensitive card never prefetches: loading the folder would ask for (and record) an open. */}
            <Link href={href(f.id)} prefetch={f.sensitive ? false : undefined} className={CARD_LINK}>
              <span className="flex items-start gap-3">
                {f.sensitive ? <LockMark className="mt-0.5 h-6 w-6 shrink-0 text-burgundy" /> : <FolderMark churchWide={f.churchWide} />}
                <span className="min-w-0">
                  <span className="block text-lg font-semibold text-navy [overflow-wrap:anywhere] group-hover:text-burgundy">{keepWhole(f.name)}</span>
                  <span className="block text-sm text-subtext">{keepWhole(f.owner)}</span>
                  {f.sensitive ? <span className="mt-1 block text-sm font-semibold text-burgundy">{SENSITIVE_COPY.cardHint}</span> : null}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                <Badge tone={f.access === "All staff" ? "neutral" : "burgundy"}>{f.access}</Badge>
              </span>
            </Link>
          </li>
        ))}
        {searching ? null : (
          <li className="min-w-0">
            <PhotosCard />
          </li>
        )}
      </ul>
    </section>
  );
}

/** The church photo library lives on Google Drive, not in the portal. */
function PhotosCard() {
  return (
    <a href={PHOTOS_URL} target="_blank" rel="noopener noreferrer" className={CARD_LINK}>
      <span className="flex items-start gap-3">
        <PhotoMark />
        <span className="min-w-0">
          <span className="block text-lg font-semibold text-navy group-hover:text-burgundy">
            Photos<span className="sr-only"> (opens in a new tab)</span>
          </span>
          <span className="block text-sm text-subtext">Church photo library on Google Drive. Ask Dwayne if it won’t open.</span>
        </span>
      </span>
      <span className="flex flex-wrap gap-2">
        <Badge>Google Drive</Badge>
      </span>
    </a>
  );
}

function PhotoMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 h-6 w-6 shrink-0 text-navy">
      <path
        fill="currentColor"
        d="M4.5 4A1.5 1.5 0 0 0 3 5.5v13A1.5 1.5 0 0 0 4.5 20h15a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 19.5 4h-15ZM8 7.5a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5ZM5 18l4.5-5.5 3 3.5 2.5-3 4 5H5Z"
      />
    </svg>
  );
}

function FolderMark({ churchWide }: { churchWide: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`mt-0.5 h-6 w-6 shrink-0 ${churchWide ? "text-gold-deep" : "text-burgundy"}`}>
      <path fill="currentColor" d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.38a1.5 1.5 0 0 1 1.06.44L11.5 7h8A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11Z" />
    </svg>
  );
}
