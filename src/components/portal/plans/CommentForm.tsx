"use client";

// One form for a section comment, a reply under one, or a reviewer's offline
// note (with the day it was discussed). An empty field is caught here, before
// the action; the comment guard decides who may post. The first field takes
// focus when the form opens; the caller returns focus when it closes.
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState, useTransition } from "react";
import { torontoDateString } from "@/lib/portal/calendar/zone";
import { addPlanComment } from "@/lib/portal/plans/actions";
import { Control } from "../calendar/FormControls";
import { Alert, Button } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

export type CommentFormKind = "comment" | "reply" | "offline";

export const NO_BODY = "Write your comment first.";
export const NO_DAY = "Choose the day it was discussed.";

const COPY: Record<CommentFormKind, { label: string; submit: string }> = {
  comment: { label: "Your comment", submit: "Post comment" },
  reply: { label: "Your reply", submit: "Post reply" },
  offline: { label: "What was discussed", submit: "Save offline note" },
};

export function CommentForm({
  ministryId,
  section,
  parentId,
  snapshotId,
  kind,
  onDone,
}: {
  ministryId: string;
  section: number;
  parentId: string | null;
  snapshotId: string | null;
  kind: CommentFormKind;
  onDone: () => void;
}) {
  const { readOnly, firstName } = useViewAs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [body, setBody] = useState("");
  const [day, setDay] = useState(() => torontoDateString(new Date()));
  const [bodyError, setBodyError] = useState<string>();
  const [dayError, setDayError] = useState<string>();
  const [error, setError] = useState<string>();
  const id = `comment-${section}-${parentId ?? "new"}-${kind}`;
  const copy = COPY[kind];

  useEffect(() => {
    document.getElementById(kind === "offline" ? `${id}-day` : id)?.focus();
    // On open only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (readOnly) return;
    const text = body.trim();
    const missingDay = kind === "offline" && day === "";
    setBodyError(text ? undefined : NO_BODY);
    setDayError(missingDay ? NO_DAY : undefined);
    setError(undefined);
    if (!text || missingDay) {
      document.getElementById(missingDay ? `${id}-day` : id)?.focus();
      return;
    }
    startTransition(async () => {
      const out = await addPlanComment({
        ministryId,
        section,
        parentId,
        snapshotId,
        body: text,
        ...(kind === "offline" ? { offline: { discussedOn: day } } : {}),
      });
      if (!out.ok) return setError(out.error);
      onDone();
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      <ReadOnlyNote firstName={firstName} className="" />
      {error ? <Alert>{error}</Alert> : null}
      {kind === "offline" ? (
        <Control id={`${id}-day`} label="Date discussed" error={dayError}>
          {(p) => <input {...p} type="date" value={day} onChange={(e) => setDay(e.target.value)} className={`${p.className} w-fit`} />}
        </Control>
      ) : null}
      <Control id={id} label={copy.label} error={bodyError}>
        {(p) => <textarea {...p} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} className={`${p.className} min-h-24 w-full resize-y field-sizing-content`} />}
      </Control>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending || readOnly}>
          {pending ? "Saving…" : copy.submit}
        </Button>
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
