"use client";

// Upload one file into a library folder. A real file input with a label; the
// stage of the upload is announced in a polite live region and errors are tied
// to the input. The same size and type rules run here and on the server.
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useRef, useState } from "react";
import { abandonUpload, beginUpload, finishUpload } from "@/lib/portal/files/actions";
import { ACCEPT, ALLOWED_SUMMARY, BUCKET, mimeForName, validateUpload } from "@/lib/portal/files/rules";
import { createPortalBrowserClient } from "@/lib/portal/supabase/browser";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import { useBannerNotice } from "./files/BannerNotice";
import { Button } from "./ui";
import { useViewAs } from "./view-as/ViewAsContext";
import { ReadOnlyNote } from "./view-as/ReadOnlyNote";

export type UploadStatus = "idle" | "checking" | "uploading" | "saving" | "done" | "error";
export type UploadState = { status: UploadStatus; fileName?: string; message?: string };

const UPLOAD_FAILED = "The upload didn’t finish. Check your connection and try again.";
const BUSY: readonly UploadStatus[] = ["checking", "uploading", "saving"];

const STEP: Record<UploadStatus, number> = { idle: 0, checking: 1, uploading: 2, saving: 3, done: 3, error: 0 };

function liveText(state: UploadState): string {
  const name = state.fileName ?? "your file";
  switch (state.status) {
    case "checking":
      return `Checking ${name}…`;
    case "uploading":
      return `Uploading ${name}…`;
    case "saving":
      return `Saving ${name} to the folder…`;
    case "done":
      return state.message ?? `Uploaded ${name}.`;
    default:
      // Errors are announced once, by the role="alert" message under the input.
      return "";
  }
}

type Props = {
  folderId: string;
  folderName: string;
  postId?: string;
  /** Dev preview only: show a fixed state instead of the idle form. */
  preview?: UploadState;
};

export function FileUpload({ folderId, folderName, postId, preview }: Props) {
  const { readOnly, firstName } = useViewAs();
  const post = postId ? { postId } : {};
  const router = useRouter();
  const ids = useId();
  const inputId = `${ids}-file`;
  const hintId = `${ids}-hint`;
  const errorId = `${ids}-error`;
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<UploadState>(preview ?? { status: "idle" });
  const banner = useBannerNotice();
  const busy = BUSY.includes(state.status);
  const error = state.status === "error" ? state.message : undefined;

  /** A full access record is not about this file, so it goes beside Lock now; every other refusal stays under the field. */
  function refuse(file: File, message: string) {
    if (message === SENSITIVE_COPY.recordFull && banner) {
      banner(message);
      return setState({ status: "idle" });
    }
    banner?.("");
    return setState({ status: "error", fileName: file.name, message });
  }

  async function upload(file: File) {
    const mime = file.type || mimeForName(file.name) || "";
    const fields = { folderId, name: file.name, size: file.size, mime };
    const local = validateUpload(fields);
    if (!local.ok) return setState({ status: "error", fileName: file.name, message: local.error });

    setState({ status: "checking", fileName: file.name });
    const begun = await beginUpload({ ...fields, ...post });
    if (!begun.ok) return refuse(file, begun.error);

    setState({ status: "uploading", fileName: file.name });
    const sent = await createPortalBrowserClient()
      .storage.from(BUCKET)
      .uploadToSignedUrl(begun.path, begun.token, file, { contentType: mime });
    if (sent.error) return setState({ status: "error", fileName: file.name, message: UPLOAD_FAILED });

    setState({ status: "saving", fileName: file.name });
    const saved = await finishUpload({ ...fields, path: begun.path, ...post });
    if (!saved.ok) {
      // The bytes landed but the library row didn't: ask the server to remove them.
      void abandonUpload({ folderId, path: begun.path, name: file.name }).catch(() => undefined);
      return refuse(file, saved.error);
    }
    setState({ status: "done", fileName: file.name, message: saved.message });
    if (input.current) input.current.value = "";
    router.refresh();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || preview || readOnly) return;
    const file = input.current?.files?.[0];
    if (!file) return setState({ status: "error", message: "Choose a file to upload." });
    upload(file).catch(() => setState({ status: "error", fileName: file.name, message: UPLOAD_FAILED }));
  }

  const describedBy = [hintId, error ? errorId : null].filter(Boolean).join(" ");
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label={`Upload a file to ${folderName}`}>
      <ReadOnlyNote firstName={firstName} className="" />
      <div className="min-w-0">
        <label htmlFor={inputId} className="mb-1 block text-sm font-semibold text-navy">
          Choose a file
        </label>
        <p id={hintId} className="mb-2 max-w-[56ch] text-xs text-subtext">
          {ALLOWED_SUMMARY}. Up to 50 MB.
        </p>
        <input
          ref={input}
          id={inputId}
          name="file"
          type="file"
          accept={ACCEPT}
          disabled={busy || readOnly}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onChange={() => (state.status === "error" || state.status === "done" ? setState({ status: "idle" }) : undefined)}
          className={`block min-h-11 w-full min-w-0 rounded border bg-white text-sm text-darktext file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-l file:border-0 file:bg-offwhite file:px-4 file:text-sm file:font-semibold file:text-navy hover:file:bg-silver/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${error ? "border-burgundy" : "border-line"}`}
        />
        {error ? (
          <p id={errorId} role="alert" className="mt-1 text-sm text-burgundy">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button type="submit" disabled={busy || readOnly}>
          {busy ? "Uploading…" : "Upload file"}
        </Button>
        <UploadProgress state={state} />
      </div>
    </form>
  );
}

/** Three steps shown as a bar (decorative) and announced as text. */
function UploadProgress({ state }: { state: UploadState }) {
  const text = liveText(state);
  const step = STEP[state.status];
  const showBar = BUSY.includes(state.status) || state.status === "done";
  return (
    <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5">
      <p role="status" aria-live="polite" className="text-sm text-navy [overflow-wrap:anywhere]">
        {text}
      </p>
      {showBar ? (
        <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-silver/60">
          <div
            className="h-full w-full origin-left rounded-full bg-burgundy transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${step / 3})` }}
          />
        </div>
      ) : null}
    </div>
  );
}
