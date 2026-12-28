"use client";

// Per-post buttons. The flags come from the loader (view.ts), which mirrors the
// forum guards: Edit for the author, Remove for the author or an admin, Pin,
// Lock and Restore for admins. The server checks again on every click.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { type ForumResult, type ModerationAction, moderateThread, removeReply, restoreReply } from "@/lib/portal/forum/actions";
import { Button } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";

type Flags = { canEdit: boolean; canRemove: boolean; canModerate: boolean; removed: boolean; pinned?: boolean; locked?: boolean };

type Props = {
  kind: "thread" | "reply";
  id: string;
  /** Names the group for screen readers ("Thread actions", "Actions for Ada’s reply"). */
  label: string;
  flags: Flags;
  /** Where to go after removing a thread that the remover can no longer see. */
  listHref: string;
  onEdit?: () => void;
  /** Dev preview only: buttons do nothing. */
  preview?: boolean;
};

type Step = { act: ModerationAction; label: string };

function stepsFor(kind: Props["kind"], f: Flags): Step[] {
  if (f.removed) return f.canModerate ? [{ act: "restore", label: "Restore" }] : [];
  const admin = kind === "thread" && f.canModerate;
  return [
    ...(admin ? [{ act: (f.pinned ? "unpin" : "pin") as ModerationAction, label: f.pinned ? "Unpin" : "Pin" }] : []),
    ...(admin ? [{ act: (f.locked ? "unlock" : "lock") as ModerationAction, label: f.locked ? "Unlock" : "Lock" }] : []),
    ...(f.canRemove ? [{ act: "remove" as const, label: "Remove" }] : []),
  ];
}

function run(kind: Props["kind"], id: string, act: ModerationAction): Promise<ForumResult> {
  if (kind === "thread") return moderateThread(id, act);
  return act === "restore" ? restoreReply(id) : removeReply(id);
}

export function ModerationBar({ kind, id, label, flags, listHref, onEdit, preview }: Props) {
  // Per-post buttons carry no note while viewing: the banner says read-only and the buttons go dim.
  const { readOnly } = useViewAs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const steps = stepsFor(kind, flags);
  const showEdit = flags.canEdit && !flags.removed && Boolean(onEdit);
  if (!showEdit && steps.length === 0) return null;

  function act(step: Step) {
    if (preview || readOnly) return;
    if (step.act === "remove" && !window.confirm(`Remove this ${kind}? ${flags.canModerate ? "You can restore it later." : "Only an admin can bring it back."}`)) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const out = await run(kind, id, step.act);
      if (!out.ok) return setError(out.error);
      setMessage(out.message ?? null);
      // Staff can't see a removed thread, so send them back to the list.
      if (kind === "thread" && step.act === "remove" && !flags.canModerate) router.push(listHref);
      else router.refresh();
    });
  }

  return (
    <div className="mt-4 border-t border-silver/60 pt-2">
      <div role="group" aria-label={label} className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {showEdit ? (
          <Button variant="quiet" disabled={pending || readOnly} onClick={onEdit}>
            Edit
          </Button>
        ) : null}
        {steps.map((s) => (
          <Button key={s.act} variant="quiet" disabled={pending || readOnly} onClick={() => act(s)}>
            {s.label}
          </Button>
        ))}
      </div>
      <p role="status" className="text-sm text-navy">
        {message}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </div>
  );
}
