"use client";

import Link from "next/link";
import { type FormEvent, useState, useTransition } from "react";
import { PRIORITY_LABELS } from "@/lib/portal/calendar/view";
import { createPost, editPost, type PostResult } from "@/lib/portal/updates/actions";
import type { PostFormData } from "@/lib/portal/updates/load";
import { BODY_MAX, PRIORITIES, TITLE_MAX, postFormValues } from "@/lib/portal/updates/schema";
import { Control } from "../calendar/FormControls";
import { FORMAT_HINT, FormattingHelp } from "../FormattingHelp";
import { Alert, Button, buttonClass } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

type Props = {
  basePath: string;
  data: PostFormData;
  /** Dev preview only: show these results and never call the server. */
  preview?: { errors?: Record<string, string>; error?: string; done?: { id: string; message: string } };
};


export function PostForm({ basePath, data, preview }: Props) {
  const { readOnly, firstName } = useViewAs();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>(preview?.errors ?? {});
  const [error, setError] = useState<string | null>(preview?.error ?? null);
  const [done, setDone] = useState<{ id: string; message: string } | null>(preview?.done ?? null);
  const editing = Boolean(data.postId);
  const init = data.initial;

  function settle(out: PostResult) {
    if (out.ok) {
      setDone({ id: out.id, message: out.message });
      return;
    }
    setErrors(out.fieldErrors ?? {});
    setError(out.error);
    const first = Object.keys(out.fieldErrors ?? {})[0];
    if (first) document.getElementById(first)?.focus();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preview || readOnly) return;
    const values = postFormValues(new FormData(e.currentTarget));
    startTransition(async () => {
      setError(null);
      setErrors({});
      const out = data.postId
        ? await editPost({ postId: data.postId, title: values.title, body: values.body, priority: values.priority })
        : await createPost(values);
      settle(out);
    });
  }

  if (done) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded border border-gold/60 bg-gold/15 px-4 py-3 font-semibold text-navy">
          {done.message}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={`${basePath}#post-${done.id}`} className={buttonClass("primary")}>
            View the update
          </Link>
          {editing ? null : (
            <p className="basis-full text-sm text-subtext">To attach files, open the update and choose Attach a file.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6" aria-describedby={error ? "post-form-error" : undefined}>
      <ReadOnlyNote firstName={firstName} className="" />
      {error ? (
        <div id="post-form-error">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <Control id="title" label="Title" error={errors.title}>
        {(p) => <input {...p} name="title" defaultValue={init.title} required minLength={3} maxLength={TITLE_MAX} autoComplete="off" />}
      </Control>
      {editing ? (
        <p className="text-sm text-subtext">
          Posted in <span className="font-semibold text-navy">{data.channelLabel}</span>. Editing marks the update “Edited” and doesn’t send any email.
        </p>
      ) : (
        <Control
          id="ministryId"
          label="Post to"
          hint="Church-wide updates are emailed to everyone who has announcement emails turned on."
          error={errors.ministryId}
        >
          {(p) => (
            <select {...p} name="ministryId" defaultValue={init.ministryId}>
              {data.channels.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </Control>
      )}
      <Control id="priority" label="Manifest priority" optional error={errors.priority}>
        {(p) => (
          <select {...p} name="priority" defaultValue={init.priority}>
            <option value="">None</option>
            {PRIORITIES.map((key) => (
              <option key={key} value={key}>
                {PRIORITY_LABELS[key]}
              </option>
            ))}
          </select>
        )}
      </Control>
      <Control id="body" label="Update" hint={FORMAT_HINT} error={errors.body}>
        {(p) => <textarea {...p} name="body" defaultValue={init.body} required maxLength={BODY_MAX} rows={10} className={`${p.className} min-h-48`} />}
      </Control>
      <FormattingHelp />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || readOnly}>
          {pending ? "Saving…" : editing ? "Save changes" : "Post update"}
        </Button>
        <Link href={basePath} className={buttonClass("secondary")}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
