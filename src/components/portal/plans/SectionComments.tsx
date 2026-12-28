"use client";

// One section's comments beside its answers: open threads first (a comment,
// then its replies one level in), resolved ones folded behind Show resolved.
// Offline notes carry a Discussed offline marker and are never counted as open
// comments, matching the board. A locked (Final) plan shows the comments and
// nothing to act on.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { resolvePlanComment } from "@/lib/portal/plans/actions";
import type { PlanCommentView } from "@/lib/portal/plans/detail";
import { openCommentCount, openCommentsLabel } from "@/lib/portal/plans/view";
import { formatDay, formatStamp } from "../admin/format";
import { Alert, Button } from "../ui";
import { CommentForm, type CommentFormKind } from "./CommentForm";
import { useViewAs } from "../view-as/ViewAsContext";

export const OFFLINE_NOTE = "Add an offline note";
export const offlineMarker = (day: string) => `Discussed offline · ${formatDay(day)}`;

type Props = {
  ministryId: string;
  section: number;
  /** The section's title, for the comments' accessible name. */
  label: string;
  /** This section's comments, oldest first. */
  comments: readonly PlanCommentView[];
  snapshotId: string | null;
  viewerId: string;
  isLead: boolean;
  canComment: boolean;
  /** Reviewers only. */
  canNote: boolean;
  locked: boolean;
};

const countRow = (c: PlanCommentView) => ({ parent_id: c.parentId, kind: c.kind, resolved_at: c.resolvedAt });

function CommentBody({ comment }: { comment: PlanCommentView }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-subtext">
        <span className="font-semibold text-navy">{comment.authorName}</span> · {formatStamp(comment.createdAt)}
      </p>
      {comment.kind === "offline_note" && comment.discussedOn ? (
        <p className="text-xs font-semibold text-burgundy">{offlineMarker(comment.discussedOn)}</p>
      ) : null}
      <p className="text-sm whitespace-pre-line text-pretty text-darktext">{comment.body}</p>
    </div>
  );
}

export function SectionComments(props: Props) {
  const { ministryId, section, label, comments, snapshotId, viewerId, isLead, canComment, canNote, locked } = props;
  // The comment form carries the read-only note; Resolve goes dim beside each comment.
  const { readOnly } = useViewAs();
  const router = useRouter();
  const [open, setOpen] = useState<{ kind: CommentFormKind; parentId: string | null } | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  // The button to focus once the open form has closed.
  const returnFocus = useRef<string | null>(null);

  useEffect(() => {
    if (open || !returnFocus.current) return;
    document.getElementById(returnFocus.current)?.focus();
    returnFocus.current = null;
  }, [open]);

  const topLevel = comments.filter((c) => c.parentId === null);
  const replies = (id: string) => comments.filter((c) => c.parentId === id);
  const unresolved = topLevel.filter((c) => c.resolvedAt === null);
  const resolved = topLevel.filter((c) => c.resolvedAt !== null);
  const writes = canComment && !locked;
  const canResolve = (c: PlanCommentView) => !locked && (isLead || c.authorId === viewerId);
  const headingId = `comments-${section}`;
  const triggerId = (kind: CommentFormKind, parentId: string | null) => `${kind}-${section}-${parentId ?? "new"}-open`;
  const close = () => {
    if (open) returnFocus.current = triggerId(open.kind, open.parentId);
    setOpen(null);
  };

  const form = (kind: CommentFormKind, parentId: string | null) => (
    <CommentForm ministryId={ministryId} section={section} parentId={parentId} snapshotId={snapshotId} kind={kind} onDone={close} />
  );

  const resolve = (c: PlanCommentView) => {
    if (readOnly) return;
    startTransition(async () => {
      setError(undefined);
      const out = await resolvePlanComment({ commentId: c.id, resolved: c.resolvedAt === null });
      if (!out.ok) return setError(out.error);
      router.refresh();
    });
  };

  const thread = (c: PlanCommentView) => (
    <li key={c.id} className="flex flex-col gap-2 border-t border-silver/70 pt-3 first:border-t-0 first:pt-0">
      <CommentBody comment={c} />
      {replies(c.id).length > 0 ? (
        <ul className="ml-4 flex flex-col gap-2 border-l-2 border-silver pl-3">
          {replies(c.id).map((r) => (
            <li key={r.id}>
              <CommentBody comment={r} />
            </li>
          ))}
        </ul>
      ) : null}
      {writes || canResolve(c) ? (
        <div className="flex flex-wrap gap-x-4">
          {writes ? (
            <Button id={triggerId("reply", c.id)} variant="quiet" onClick={() => setOpen({ kind: "reply", parentId: c.id })}>
              Reply
            </Button>
          ) : null}
          {canResolve(c) ? (
            <Button variant="quiet" disabled={pending || readOnly} onClick={() => resolve(c)}>
              {c.resolvedAt === null ? "Mark resolved" : "Mark open"}
            </Button>
          ) : null}
        </div>
      ) : null}
      {writes && open?.kind === "reply" && open.parentId === c.id ? form("reply", c.id) : null}
    </li>
  );

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg bg-offwhite/60 p-4 ring-1 ring-silver/70">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold text-navy">
          Comments<span className="sr-only"> on {label}</span>
        </h3>
        <p className="text-xs text-subtext">{openCommentsLabel(openCommentCount(comments.map(countRow)))}</p>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {unresolved.length > 0 ? <ul className="flex flex-col gap-3">{unresolved.map(thread)}</ul> : null}
      {resolved.length > 0 ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-burgundy">Show resolved ({resolved.length})</summary>
          <ul className="mt-2 flex flex-col gap-3">{resolved.map(thread)}</ul>
        </details>
      ) : null}
      {writes && open && open.parentId === null ? form(open.kind, null) : null}
      {writes && !(open && open.parentId === null) ? (
        <div className="flex flex-wrap gap-3">
          <Button id={triggerId("comment", null)} variant="secondary" onClick={() => setOpen({ kind: "comment", parentId: null })}>
            Add a comment
          </Button>
          {canNote ? (
            <Button id={triggerId("offline", null)} variant="secondary" onClick={() => setOpen({ kind: "offline", parentId: null })}>
              {OFFLINE_NOTE}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
