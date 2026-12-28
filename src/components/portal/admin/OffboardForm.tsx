"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { offboardPerson, retryOffboardBan } from "@/lib/portal/admin/offboard";
import { FormMessage } from "../auth/fields";
import { buttonClass } from "../ui";
import { INPUT } from "./format";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

type Props = {
  person: { id: string; fullName: string };
  successors: { id: string; name: string }[];
  /** The person was offboarded before; running it again retries only the sign-in block. */
  again?: boolean;
  /** Dev preview only: never call the server. */
  preview?: boolean;
};

const DANGER = "inline-flex min-h-11 items-center justify-center rounded border border-burgundy bg-white px-4 py-2.5 text-sm font-semibold text-burgundy hover:bg-burgundy/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Outcome = { ok: true; banned: boolean; feedRevoked: boolean | null } | { ok: false; error: string };

function outcome(name: string, r: Outcome, retry: boolean): ActionResult {
  if (!r.ok) return r;
  const feed = r.feedRevoked === null ? " We couldn’t turn off their calendar feed, but it stops working while they’re suspended." : "";
  return {
    ok: true,
    message: retry
      ? r.banned
        ? `${name}’s sign-in is now blocked.${feed}`
        : `We still couldn’t block ${name}’s sign-in. Try again in a minute.${feed}`
      : r.banned
        ? `${name} is offboarded.${feed}`
        : `${name} is offboarded and can’t see portal content, but we couldn’t block their sign-in. Select Offboard again to retry.${feed}`,
  };
}

/** The successor picker and the confirm step for offboarding one person. */
export function OffboardForm({ person, successors, again = false, preview = false }: Props) {
  const { readOnly, firstName } = useViewAs();
  const [successor, setSuccessor] = useState("");
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const label = again ? `Offboard ${person.fullName} again` : `Offboard ${person.fullName}`;

  const go = () => {
    setAsking(false);
    if (preview || readOnly) return;
    startTransition(async () => {
      const r = again
        ? await retryOffboardBan(person.id)
        : await offboardPerson({ profileId: person.id, successorId: successor || null });
      setResult(outcome(person.fullName, r, again));
    });
  };

  return (
    <div className="space-y-4">
      <ReadOnlyNote firstName={firstName} className="" />
      {again ? null : (
        <div className="space-y-1">
          <label htmlFor="successor" className="block text-sm font-semibold text-navy">
            Who takes over their upcoming events? (optional)
          </label>
          <select
            id="successor"
            className={`${INPUT} min-h-11 w-full max-w-sm`}
            value={successor}
            onChange={(e) => setSuccessor(e.target.value)}
          >
            <option value="">No one yet</option>
            {successors.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <p className="max-w-[56ch] text-xs text-pretty text-subtext">
            Events only move to someone who leads, or belongs to that event’s ministry. The rest are left without an owner for you to sort out.
          </p>
        </div>
      )}

      {asking ? (
        <div role="group" aria-label={label} className="space-y-3 rounded border border-burgundy/30 bg-burgundy/5 p-4">
          <p className="text-sm text-darktext">
            Offboard {person.fullName}? They’ll be signed out, removed from their ministries and blocked from signing in. Their past posts and files stay.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={DANGER} onClick={go} disabled={pending}>
              Confirm
            </button>
            <button type="button" className={buttonClass("secondary")} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={DANGER} disabled={pending || readOnly} onClick={() => setAsking(true)}>
          {pending ? "Please wait…" : label}
        </button>
      )}
      <FormMessage result={result} />
    </div>
  );
}
