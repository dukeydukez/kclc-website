"use client";

// The per-ministry controls on the plan board: a status select, a file picker
// limited to the ministry's own folder, and a link to the current file. The
// loader only offers this to people the database will accept (view.ts); the
// server checks again on every save.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { downloadUrl } from "@/lib/portal/files/actions";
import type { PlanStatus } from "@/lib/portal/database.aliases";
import { updatePlan } from "@/lib/portal/plans/actions";
import { PLAN_STATUSES } from "@/lib/portal/plans/statuses";
import type { PlanFile, PlanRow } from "@/lib/portal/plans/legacy-view";
import { SELECT_CLASS } from "../calendar/CalendarFilters";
import { Button, Field } from "../ui";

const NO_FILE = "";

/**
 * Opens the plan file with a fresh signed link. Preview: does nothing. Shows the
 * file's name, or with `open` a short "Open" whose spoken name adds the file.
 */
export function PlanFileButton({ file, preview, open: short }: { file: PlanFile; preview?: boolean; open?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function open() {
    if (preview) return;
    setError(null);
    startTransition(async () => {
      const out = await downloadUrl(file.id);
      if (out.ok) window.location.assign(out.url);
      else setError(out.error);
    });
  }

  return (
    <span className="inline-flex flex-col items-start">
      <Button
        variant="quiet"
        disabled={pending}
        onClick={open}
        aria-label={short ? `Open ${file.name}` : `Download ${file.name}`}
        className="text-left text-balance [overflow-wrap:anywhere]"
      >
        {short ? "Open" : file.name}
      </Button>
      {error ? (
        <span role="alert" className="text-sm text-burgundy">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export function PlanRowEditor({ row, preview }: { row: PlanRow; preview?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PlanStatus>(row.status);
  const [fileId, setFileId] = useState(row.file?.id ?? NO_FILE);
  // The concurrency token belongs to the same snapshot as status and fileId.
  // A board refresh (someone saved another row) brings a newer row.updatedAt
  // without re-seeding these, so sending the prop would let a stale edit match
  // and quietly undo the newer change. Only after this editor's own save does
  // it take the refreshed row: status, file and token together.
  const [seenAt, setSeenAt] = useState(row.updatedAt);
  const [awaitingOwnSave, setAwaitingOwnSave] = useState(false);
  if (awaitingOwnSave && row.updatedAt !== seenAt) {
    setAwaitingOwnSave(false);
    setSeenAt(row.updatedAt);
    setStatus(row.status);
    setFileId(row.file?.id ?? NO_FILE);
  }
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const statusId = `plan-status-${row.ministryId}`;
  const fileFieldId = `plan-file-${row.ministryId}`;
  const noFilesId = `plan-no-files-${row.ministryId}`;
  const noFiles = row.hasFolder && row.fileChoices.length === 0;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preview) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const out = await updatePlan({ ministryId: row.ministryId, status, fileId: fileId || null, updatedAt: seenAt });
      if (!out.ok) return setError(out.error);
      setMessage(out.message ?? null);
      setAwaitingOwnSave(true);
      router.refresh();
    });
  }

  return (
    <form onSubmit={save} className="mt-4 border-t border-silver/60 pt-4">
      <div
        className={`grid gap-4 sm:items-end ${row.hasFolder ? "sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto]" : "sm:grid-cols-[minmax(0,12rem)_auto] sm:justify-start"}`}
      >
        <Field label="Status" htmlFor={statusId}>
          <select id={statusId} value={status} onChange={(e) => setStatus(e.target.value as PlanStatus)} className={SELECT_CLASS}>
            {PLAN_STATUSES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        {row.hasFolder ? (
          <Field label="Plan file" htmlFor={fileFieldId}>
            <div className="flex items-center gap-3">
              <select
                id={fileFieldId}
                aria-describedby={noFiles ? noFilesId : undefined}
                value={fileId}
                onChange={(e) => setFileId(e.target.value)}
                className={`${SELECT_CLASS} min-w-0 flex-1`}
              >
                <option value={NO_FILE}>No file</option>
                {row.fileChoices.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              {row.file ? <PlanFileButton file={row.file} preview={preview} open /> : null}
            </div>
          </Field>
        ) : null}
        <Button type="submit" disabled={pending} aria-label={`Save ${row.ministryName} plan`} className="text-balance">
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      {noFiles ? (
        <p id={noFilesId} className="mt-2 text-xs text-subtext">
          No files in this ministry’s folder yet. Upload the plan in Files, then choose it here.
        </p>
      ) : null}
      <div aria-live="polite" className="mt-2 empty:hidden">
        {error ? (
          <p role="alert" className="text-sm text-burgundy">
            {error}
          </p>
        ) : message ? (
          <p className="text-sm text-subtext">{message}</p>
        ) : null}
      </div>
    </form>
  );
}
