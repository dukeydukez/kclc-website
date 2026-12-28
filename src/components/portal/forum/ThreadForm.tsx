"use client";

// Start a thread, or edit one in place. The guidance line follows the chosen
// category, so it sits above the form whenever Prayer & Needs is picked.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import type { ForumCategory } from "@/lib/portal/database.aliases";
import { type ForumResult, createThread, editThread } from "@/lib/portal/forum/actions";
import { FORUM_CATEGORIES, FORUM_CATEGORY_KEYS } from "@/lib/portal/forum/categories";
import { BODY_MAX, TITLE_MAX, TITLE_MIN } from "@/lib/portal/forum/schema";
import { Control } from "../calendar/FormControls";
import { Alert, Button, buttonClass, pageClass } from "../ui";
import { FORMAT_HINT, FormattingHelp } from "../FormattingHelp";
import { CategoryGuidance } from "./CategoryTabs";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

export type FormPreview = { error?: string; errors?: Record<string, string> };

type Props = {
  basePath: string;
  initial: { category: ForumCategory; title: string; body: string };
  /** Set when editing an existing thread in place. */
  threadId?: string;
  /** Inline edit: closes the editor. */
  onDone?: () => void;
  /** Dev preview only: show these results and never call the server. */
  preview?: FormPreview;
};

const isCategory = (v: string): v is ForumCategory => (FORUM_CATEGORY_KEYS as readonly string[]).includes(v);

export function ThreadForm({ basePath, initial, threadId, onDone, preview }: Props) {
  const { readOnly, firstName } = useViewAs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [category, setCategory] = useState<ForumCategory>(initial.category);
  const [errors, setErrors] = useState<Record<string, string>>(preview?.errors ?? {});
  const [error, setError] = useState<string | null>(preview?.error ?? null);
  const editing = Boolean(threadId);
  const prefix = threadId ? `thread-${threadId}-` : "";
  const errorId = `${prefix}thread-form-error`;

  function settle(out: ForumResult) {
    if (out.ok) {
      if (threadId) {
        onDone?.();
        router.refresh();
      } else {
        router.push(`${basePath}/${out.id}`);
      }
      return;
    }
    setErrors(out.fieldErrors ?? {});
    setError(out.error);
    const first = Object.keys(out.fieldErrors ?? {})[0];
    if (first) document.getElementById(`${prefix}${first}`)?.focus();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preview || readOnly) return;
    const form = new FormData(e.currentTarget);
    const values = { category: String(form.get("category") ?? ""), title: String(form.get("title") ?? ""), body: String(form.get("body") ?? "") };
    startTransition(async () => {
      setError(null);
      setErrors({});
      settle(threadId ? await editThread(threadId, values) : await createThread(values));
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6" aria-describedby={error ? errorId : undefined}>
      <ReadOnlyNote firstName={firstName} className="" />
      {error ? (
        <div id={errorId}>
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <CategoryGuidance category={category} />
      <Control id={`${prefix}category`} label="Category" error={errors.category}>
        {(p) => (
          <select {...p} name="category" value={category} onChange={(e) => isCategory(e.target.value) && setCategory(e.target.value)}>
            {FORUM_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        )}
      </Control>
      <Control id={`${prefix}title`} label="Title" error={errors.title}>
        {(p) => <input {...p} name="title" defaultValue={initial.title} required minLength={TITLE_MIN} maxLength={TITLE_MAX} autoComplete="off" />}
      </Control>
      <Control id={`${prefix}body`} label="Message" hint={FORMAT_HINT} error={errors.body}>
        {(p) => <textarea {...p} name="body" defaultValue={initial.body} required maxLength={BODY_MAX} rows={8} className={`${p.className} min-h-40`} />}
      </Control>
      <FormattingHelp autolinks />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || readOnly}>
          {pending ? "Saving…" : editing ? "Save changes" : "Post thread"}
        </Button>
        {onDone ? (
          <Button variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        ) : (
          <Link href={basePath} className={buttonClass("secondary")}>
            Cancel
          </Link>
        )}
      </div>
      {editing ? <p className="text-sm text-pretty text-subtext">Saving marks the thread “Edited”.</p> : null}
    </form>
  );
}

const BACK =
  "inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** The New thread page: back link, heading and the form in a card. */
export function NewThreadScreen({ basePath, category, preview }: { basePath: string; category: ForumCategory; preview?: FormPreview }) {
  return (
    <div className={pageClass("3xl")}>
      <Link href={basePath} className={BACK}>
        <span aria-hidden="true">←</span> All threads
      </Link>
      <h1 className="mb-6 mt-3 font-[family-name:var(--font-display)] text-3xl text-balance text-navy sm:text-4xl">New thread</h1>
      <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
        <ThreadForm basePath={basePath} initial={{ category, title: "", body: "" }} preview={preview} />
      </div>
    </div>
  );
}
