"use client";

// The reply box under a thread, and the inline editor for a reply. Refusals
// (locked, posting quickly, removed) arrive as copy from mapForumError.
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState, useTransition } from "react";
import { type ForumResult, createReply, editReply } from "@/lib/portal/forum/actions";
import { BODY_MAX } from "@/lib/portal/forum/schema";
import { Control } from "../calendar/FormControls";
import { Alert, Button } from "../ui";
import { FORMAT_HINT, FormattingHelp } from "../FormattingHelp";
import type { FormPreview } from "./ThreadForm";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

type Props = {
  threadId: string;
  /** Set when editing an existing reply in place. */
  replyId?: string;
  initialBody?: string;
  onDone?: () => void;
  /** Dev preview only: show these results and never call the server. */
  preview?: FormPreview;
};

export function ReplyForm({ threadId, replyId, initialBody = "", onDone, preview }: Props) {
  const { readOnly, firstName } = useViewAs();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(preview?.error ?? null);
  const [fieldError, setFieldError] = useState<string | undefined>(preview?.errors?.body);
  const [posted, setPosted] = useState<string | null>(null);
  const id = replyId ? `reply-${replyId}-body` : `reply-${threadId}-new`;

  function settle(out: ForumResult) {
    if (!out.ok) {
      setFieldError(out.fieldErrors?.body);
      setError(out.error);
      if (out.fieldErrors?.body) document.getElementById(id)?.focus();
      return;
    }
    if (replyId) onDone?.();
    else {
      form.current?.reset();
      setPosted(out.message ?? "Posted.");
    }
    router.refresh();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preview || readOnly) return;
    const body = String(new FormData(e.currentTarget).get("body") ?? "");
    startTransition(async () => {
      setError(null);
      setFieldError(undefined);
      setPosted(null);
      settle(replyId ? await editReply(replyId, { body }) : await createReply(threadId, { body }));
    });
  }

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="space-y-4">
      <ReadOnlyNote firstName={firstName} className="" />
      {error ? <Alert>{error}</Alert> : null}
      <Control id={id} label={replyId ? "Edit reply" : "Your reply"} hint={replyId ? undefined : FORMAT_HINT} error={fieldError}>
        {(p) => <textarea {...p} name="body" defaultValue={initialBody} required maxLength={BODY_MAX} rows={replyId ? 5 : 4} className={`${p.className} min-h-28`} />}
      </Control>
      {replyId ? null : <FormattingHelp autolinks />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || readOnly}>
          {pending ? "Saving…" : replyId ? "Save changes" : "Post reply"}
        </Button>
        {onDone ? (
          <Button variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
        <p role="status" className="text-sm font-semibold text-navy">
          {posted}
        </p>
      </div>
    </form>
  );
}
