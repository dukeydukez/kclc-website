import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { SensitiveAccessData } from "@/lib/portal/admin/sensitive-access-load";
import { SENSITIVE_KIND_LABELS, formatLockTime, keepWhole } from "@/lib/portal/files/sensitive";
import { Empty } from "./AdminFrame";
import { INPUT, SECONDARY } from "./format";

const DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Toronto" });

/** "December 16, 2026, 3:27 p.m." in Toronto. */
function when(iso: string): string {
  const at = new Date(iso);
  return `${DAY.format(at)}, ${formatLockTime(at)}`;
}

/** An email breaks only after "@" or ".", never in the middle of a domain label. */
function EmailBreaks({ email }: { email: string }) {
  const parts = email.split(/(?<=[@.])/);
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? <wbr /> : null}
          {part}
        </Fragment>
      ))}
    </>
  );
}

/** Binds the last two words so a long name never ends on a lone word. */
const keepTail = (name: string) => name.replace(/ (\S{1,20})$/, "\u00a0$1");

/** A hyphenated word of 20 characters or fewer never breaks at its hyphen (follow-up). Longer ones may wrap. */
function KeepHyphenated({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\S+-\S+)/).map((part, i) =>
        i % 2 === 1 && part.length <= 20 ? (
          <span key={i} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

function olderHref(basePath: string, folderId: string | null, before: number): string {
  const params = new URLSearchParams();
  if (folderId) params.set("folder", folderId);
  params.set("before", String(before));
  return `${basePath}?${params.toString()}`;
}

/** The sensitive folder record: who opened what, and when. Super admins only; nobody can edit it. */
export function SensitiveAccessScreen({ basePath, data }: { basePath: string; data: SensitiveAccessData }) {
  return (
    <div className="rounded-lg bg-white p-4 shadow-sm sm:p-6">
      <p className="mb-4 max-w-[64ch] text-sm text-subtext">
        Every code attempt, open, view, download, upload and delete in a sensitive folder, newest first, 100 at a time. Times are
        Toronto time. Names are as they were at the time; the email under each name is the person’s sign-in email now.
      </p>
      <form method="get" action={basePath} className="mb-5 flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <label htmlFor="record-folder" className="mb-1 block text-sm font-semibold text-navy">
            Folder
          </label>
          <select id="record-folder" name="folder" defaultValue={data.folderId ?? ""} className={`${INPUT} max-w-full`}>
            <option value="">All sensitive folders</option>
            {data.folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={SECONDARY}>
          Show
        </button>
      </form>
      {data.entries.length === 0 ? (
        <Empty>Nothing recorded yet.</Empty>
      ) : (
        // Below sm each row stacks with its own labels, so nothing scrolls sideways at 390.
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Sensitive folder record, newest first</caption>
          <thead className="text-xs uppercase tracking-wide text-burgundy sr-only sm:not-sr-only">
            <tr>
              <th scope="col" className="pb-2 pr-4">When</th>
              <th scope="col" className="pb-2 pr-4">Who</th>
              <th scope="col" className="pb-2 pr-4">What happened</th>
              <th scope="col" className="pb-2 pr-4">Folder</th>
              <th scope="col" className="pb-2">File</th>
            </tr>
          </thead>
          <tbody>
            {data.entries.map((e) => (
              <tr key={e.id} className="border-t border-silver align-top max-sm:block max-sm:py-3">
                <Cell label="When">{when(e.at)}</Cell>
                <Cell label="Who">
                  {e.actorName}
                  <span className="block text-xs text-subtext max-sm:[overflow-wrap:anywhere] sm:[overflow-wrap:normal]">
                    {e.actorEmail ? <EmailBreaks email={e.actorEmail} /> : "Email not on file"}
                  </span>
                </Cell>
                <Cell label="What happened">{SENSITIVE_KIND_LABELS[e.kind] ?? e.kind}</Cell>
                <Cell label="Folder"><KeepHyphenated text={keepTail(keepWhole(e.folderName))} /></Cell>
                <Cell label="File" last>
                  {e.fileName ? <KeepHyphenated text={e.fileName} /> : "None"}
                </Cell>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data.older !== null ? (
        <div className="mt-5">
          <Link href={olderHref(basePath, data.folderId, data.older)} prefetch={false} className={SECONDARY}>
            Older
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function Cell({ label, last = false, children }: { label: string; last?: boolean; children: ReactNode }) {
  return (
    <td className={`py-2 [overflow-wrap:anywhere] max-sm:block max-sm:py-0.5 ${last ? "" : "sm:pr-4"}`}>
      <span className="font-semibold text-navy sm:hidden">
        {label}:{" "}
      </span>
      <span>{children}</span>
    </td>
  );
}
