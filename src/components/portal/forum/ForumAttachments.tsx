"use client";

// A post's files: download links for everyone who can read the post, and an
// attach control for its author. Upload follows the Phase 1 FileUpload flow
// (begin -> uploadToSignedUrl -> finish -> abandon on refusal), against the
// forum attachment actions instead of the library's.
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useRef, useState, useTransition } from "react";
import { abandonForumAttachment, beginForumAttachment, finishForumAttachment, forumAttachmentUrl } from "@/lib/portal/forum/attachments";
import type { ForumAttachment } from "@/lib/portal/forum/view";
import { ACCEPT, ALLOWED_SUMMARY, BUCKET, mimeForName, validateUpload } from "@/lib/portal/files/rules";
import { createPortalBrowserClient } from "@/lib/portal/supabase/browser";
import { viewAsFileHref } from "@/lib/portal/access";
import { Button, buttonClass } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

const MAX_FILES = 5;
const UPLOAD_FAILED = "The upload didn’t finish. Check your connection and try again.";

type Props = {
  threadId: string;
  replyId?: string;
  attachments: readonly ForumAttachment[];
  /** The author, while the post is live. */
  canAttach: boolean;
  /** Dev preview only: buttons do nothing. */
  preview?: boolean;
};

function DownloadButton({ file, preview }: { file: ForumAttachment; preview?: boolean }) {
  // While viewing, a plain GET link to the read-only route: the proxy refuses every POST.
  const { readOnly } = useViewAs();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function download() {
    if (preview) return;
    setError(null);
    startTransition(async () => {
      const out = await forumAttachmentUrl(file.id);
      if (out.ok) window.location.assign(out.url);
      else setError(out.error);
    });
  }
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      {readOnly && !preview ? (
        <a href={viewAsFileHref("forum", file.id, "download")} download className={buttonClass("secondary")} aria-label={`Download ${file.name}`}>
          Download
        </a>
      ) : (
        <Button variant="secondary" disabled={pending} onClick={download} aria-label={`Download ${file.name}`}>
          Download
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function AttachForm({ threadId, replyId, preview }: { threadId: string; replyId?: string; preview?: boolean }) {
  const { readOnly, firstName } = useViewAs();
  const router = useRouter();
  const ids = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputId = `${ids}-file`;
  const hintId = `${ids}-hint`;
  const errorId = `${ids}-error`;

  async function upload(file: File) {
    const mime = file.type || mimeForName(file.name) || "";
    const fields = { threadId, ...(replyId ? { replyId } : {}), name: file.name, size: file.size, mime };
    const local = validateUpload(fields);
    if (!local.ok) return setError(local.error);
    setStatus(`Checking ${file.name}…`);
    const begun = await beginForumAttachment(fields);
    if (!begun.ok) return setError(begun.error);
    setStatus(`Uploading ${file.name}…`);
    const sent = await createPortalBrowserClient().storage.from(BUCKET).uploadToSignedUrl(begun.path, begun.token, file, { contentType: mime });
    if (sent.error) return setError(UPLOAD_FAILED);
    setStatus(`Saving ${file.name}…`);
    const saved = await finishForumAttachment({ ...fields, path: begun.path });
    if (!saved.ok) {
      void abandonForumAttachment({ threadId, path: begun.path, name: file.name }).catch(() => undefined);
      return setError(saved.error);
    }
    setStatus(saved.message ?? `Attached ${file.name}.`);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || preview || readOnly) return;
    const file = input.current?.files?.[0];
    if (!file) return setError("Choose a file to upload.");
    setError(null);
    setStatus("");
    setBusy(true);
    upload(file)
      .catch(() => setError(UPLOAD_FAILED))
      .finally(() => setBusy(false));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <ReadOnlyNote firstName={firstName} className="" />
      <div className="min-w-0">
        <label htmlFor={inputId} className="mb-1 block text-sm font-semibold text-navy">
          Choose a file
        </label>
        <p id={hintId} className="mb-2 text-xs text-subtext">
          {ALLOWED_SUMMARY}. Up to 50 MB. Up to {MAX_FILES}&nbsp;files a post.
        </p>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={ACCEPT}
          disabled={busy || readOnly}
          aria-describedby={[hintId, error ? errorId : null].filter(Boolean).join(" ")}
          aria-invalid={error ? true : undefined}
          onChange={() => setError(null)}
          className={`block min-h-11 w-full min-w-0 rounded border bg-white text-sm text-darktext file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-l file:border-0 file:bg-offwhite file:px-4 file:text-sm file:font-semibold file:text-navy hover:file:bg-silver/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${error ? "border-burgundy" : "border-line"}`}
        />
        {error ? (
          <p id={errorId} role="alert" className="mt-1 text-sm text-burgundy">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={busy || readOnly}>
          {busy ? "Uploading…" : "Upload file"}
        </Button>
        <p role="status" aria-live="polite" className="text-sm text-navy [overflow-wrap:anywhere]">
          {status}
        </p>
      </div>
    </form>
  );
}

export function ForumAttachments({ threadId, replyId, attachments, canAttach, preview }: Props) {
  if (attachments.length === 0 && !canAttach) return null;
  const full = attachments.length >= MAX_FILES;
  // The opening post sits under the thread's h1; replies sit under the Replies h2.
  const Heading = replyId ? "h3" : "h2";
  return (
    <div className="mt-5 space-y-3">
      {attachments.length > 0 ? (
        <div className="border-t border-silver/60 pt-4">
          <Heading className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Attachments</Heading>
          <ul className="mt-2 divide-y divide-silver/60">
            {attachments.map((a) => (
              <li key={a.id} className="flex flex-col gap-2 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-navy [overflow-wrap:anywhere]">{a.name}</p>
                  <p className="text-sm text-subtext">
                    {a.kind} · {a.size}
                  </p>
                </div>
                <DownloadButton file={a} preview={preview} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {canAttach && full ? <p className="text-sm text-subtext">This post has {MAX_FILES} files, the most it can hold.</p> : null}
      {canAttach && !full ? (
        <details className="group rounded border border-silver/70 bg-offwhite/50 px-4 py-2 open:pb-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="inline-block text-burgundy transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none">
              ▸
            </span>
            Attach a file
          </summary>
          <AttachForm threadId={threadId} replyId={replyId} preview={preview} />
        </details>
      ) : null}
    </div>
  );
}
