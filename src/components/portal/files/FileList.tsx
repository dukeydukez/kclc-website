import Link from "next/link";
import type { FileEntry } from "@/lib/portal/files/view";
import { Badge } from "../ui";
import { FileActions } from "./FileActions";
import { FileThumb } from "./FileThumb";

const FOLDER_LINK =
  "rounded font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = {
  files: FileEntry[];
  canDelete: boolean;
  /** Shown on each row in place of the delete control (church-wide folders, non-admins). */
  deleteNote?: string | null;
  /** Search results link to each file's folder. */
  folderHref?: (folderId: string) => string;
  /** A sensitive folder's id, so a stale list after it re-locks gets the locked-again copy. */
  folderId?: string;
  /** Dev preview only: an error line on the first row's buttons. */
  previewError?: string;
};

export function FileList({ files, canDelete, deleteNote, folderHref, folderId, previewError }: Props) {
  return (
    <ul className="divide-y divide-silver/60">
      {files.map((f, i) => (
        <li key={f.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            {f.thumbUrl ? <FileThumb src={f.thumbUrl} /> : null}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="min-w-0 font-semibold text-navy [overflow-wrap:anywhere]">{f.name}</p>
                <Badge>{f.kind}</Badge>
              </div>
              <p className="mt-1 text-sm text-subtext">
                {f.size} · Uploaded by {f.uploadedBy} on {f.uploadedOn}
                {f.folder && folderHref ? (
                  <>
                    {" "}
                    · in{" "}
                    <Link href={folderHref(f.folder.id)} className={FOLDER_LINK}>
                      {f.folder.name}
                    </Link>
                  </>
                ) : null}
              </p>
            </div>
          </div>
          <FileActions
            fileId={f.id}
            folderId={folderId}
            name={f.name}
            viewable={f.preview !== null}
            canDelete={canDelete}
            deleteNote={canDelete ? null : deleteNote}
            previewError={i === 0 ? previewError : undefined}
          />
        </li>
      ))}
    </ul>
  );
}
