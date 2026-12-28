"use client";

// Per-file buttons. Downloads and views fetch a fresh 60-second signed link on
// click; deletes ask first. The server checks rights again either way.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteFile, downloadUrl, viewUrl } from "@/lib/portal/files/actions";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import { viewAsFileHref } from "@/lib/portal/access";
import { Button, buttonClass } from "../ui";
import { useBannerNotice } from "./BannerNotice";
import { useViewAs } from "../view-as/ViewAsContext";

type Props = {
  fileId: string;
  /** Set in a sensitive folder; the server checks it before using it. */
  folderId?: string;
  name: string;
  canDelete: boolean;
  /** PDFs and images also get a View button that opens in a new tab. */
  viewable?: boolean;
  /** Replaces the delete control where only an admin may delete. */
  deleteNote?: string | null;
  /** Dev preview only: an error line to show as if a click had just failed. */
  previewError?: string;
};

export function FileActions({ fileId, folderId, name, canDelete, viewable = false, deleteNote, previewError }: Props) {
  // While viewing, View and Download are plain links to the read-only GET route; Delete is a write.
  const { readOnly } = useViewAs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [localError, setLocalError] = useState<string | null>(previewError ?? null);
  const banner = useBannerNotice();
  // A full access record is not about this one file, so it goes beside Lock now.
  const setError = (message: string | null) => {
    if (message === SENSITIVE_COPY.recordFull && banner) banner(message);
    else {
      banner?.("");
      setLocalError(message);
    }
  };
  const error = localError;

  function download() {
    setError(null);
    startTransition(async () => {
      const out = await downloadUrl(fileId, folderId);
      if (out.ok) window.location.assign(out.url);
      else setError(out.error);
    });
  }

  // The tab opens inside the click so popup blockers allow it, then goes to the link once it's signed.
  function view() {
    setError(null);
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    startTransition(async () => {
      const out = await viewUrl(fileId, folderId);
      if (out.ok && tab) tab.location.href = out.url;
      else if (out.ok) window.location.assign(out.url);
      else {
        tab?.close();
        setError(out.error);
      }
    });
  }

  function remove() {
    if (readOnly) return;
    if (!window.confirm(`Delete “${name}”? People won’t be able to download it any more.`)) return;
    setError(null);
    startTransition(async () => {
      const out = await deleteFile(fileId, folderId);
      if (out.ok) router.refresh();
      else setError(out.error);
    });
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        {readOnly ? (
          // Plain GET links while viewing: the proxy refuses every POST, so no action is called.
          <>
            {viewable ? (
              <a
                href={viewAsFileHref("library", fileId, "view")}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass("secondary")}
                aria-label={`View ${name} (opens in a new tab)`}
              >
                View
              </a>
            ) : null}
            <a href={viewAsFileHref("library", fileId, "download")} download className={buttonClass("secondary")} aria-label={`Download ${name}`}>
              Download
            </a>
          </>
        ) : (
          <>
            {viewable ? (
              <Button variant="secondary" disabled={pending} onClick={view} aria-label={`View ${name} (opens in a new tab)`}>
                View
              </Button>
            ) : null}
            <Button variant="secondary" disabled={pending} onClick={download} aria-label={`Download ${name}`}>
              Download
            </Button>
          </>
        )}
        {canDelete ? (
          <Button variant="quiet" disabled={pending || readOnly} onClick={remove} aria-label={`Delete ${name}`} className="sm:mr-2">
            Delete
          </Button>
        ) : null}
      </div>
      {!canDelete && deleteNote ? <p className="text-xs text-subtext">{deleteNote}</p> : null}
      {error ? (
        <p role="alert" className="max-w-xs text-sm text-burgundy sm:text-right">
          {error}
        </p>
      ) : null}
    </div>
  );
}
