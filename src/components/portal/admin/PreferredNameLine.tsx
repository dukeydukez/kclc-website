"use client";

// The person page's preferred name, with a super admin's Clear button. The
// button shows only while a preferred name is set. clearPreferredName checks
// the super admin again and the database audits the change.
import { useState, useTransition } from "react";
import { clearPreferredName } from "@/lib/portal/admin/actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { FormMessage } from "../auth/fields";
import { Button } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

const GENERIC = "Something went wrong. Please try again.";

export function PreferredNameLine({
  profileId,
  initial,
  preview = false,
}: {
  profileId: string;
  initial: string | null;
  /** Dev preview only: clears locally and never calls the server. */
  preview?: boolean;
}) {
  const { readOnly, firstName } = useViewAs();
  const [name, setName] = useState(initial);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function clear() {
    if (readOnly) return;
    setResult(null);
    if (preview) {
      setName(null);
      return;
    }
    startTransition(async () => {
      let outcome: ActionResult;
      try {
        outcome = await clearPreferredName(profileId);
      } catch {
        outcome = { ok: false, error: GENERIC };
      }
      if (outcome.ok) setName(null);
      setResult(outcome);
    });
  }

  return (
    <div className="mt-3">
      <FormMessage result={result} />
      {name ? <ReadOnlyNote firstName={firstName} className="mb-2" /> : null}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 text-sm text-darktext [overflow-wrap:anywhere]">
          Preferred name: <strong className="text-navy">{name ?? "None"}</strong>
        </p>
        {name ? (
          <Button variant="secondary" disabled={pending || readOnly} onClick={clear}>
            Clear preferred name
          </Button>
        ) : null}
      </div>
    </div>
  );
}
