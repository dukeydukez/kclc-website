"use client";

// Per-file buttons. Downloads fetch a fresh 60-second signed link on click;
// deletes ask first. The server checks rights again either way.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteFile, downloadUrl } from "@/lib/portal/files/actions";
import { Button } from "../ui";

type Props = {
  fileId: string;
  name: string;
  canDelete: boolean;
  /** Replaces the delete control where only an admin may delete. */
  deleteNote?: string | null;
};

export function FileActions({ fileId, name, canDelete, deleteNote }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function download() {
    setError(null);
    startTransition(async () => {
      const out = await downloadUrl(fileId);
      if (out.ok) window.location.assign(out.url);
      else setError(out.error);
    });
  }

  function remove() {
    if (!window.confirm(`Delete “${name}”? People won’t be able to download it any more.`)) return;
    setError(null);
    startTransition(async () => {
      const out = await deleteFile(fileId);
      if (out.ok) router.refresh();
      else setError(out.error);
    });
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" disabled={pending} onClick={download} aria-label={`Download ${name}`}>
          Download
        </Button>
        {canDelete ? (
          <Button variant="quiet" disabled={pending} onClick={remove} aria-label={`Delete ${name}`}>
            Delete
          </Button>
        ) : null}
      </div>
      {!canDelete && deleteNote ? <p className="text-xs text-subtext">{deleteNote}</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </div>
  );
}
