"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { UNNAMED_PERSON, oneLine, shortName } from "@/lib/portal/names";
import { startViewAs } from "@/lib/portal/view-as/actions";
import { FormMessage } from "../auth/fields";
import { PRIMARY, SECONDARY } from "../admin/format";
import { announceViewChange } from "./broadcast";
import { goTo } from "./reload";
import { useViewAs } from "./ViewAsContext";

const START_FAILED = "We couldn’t start viewing as them. Please try again.";

/**
 * "View as" on an approved person's row and page, for a Super Admin. Asks first,
 * then starts the view and loads /portal in full as them. Not offered while
 * already viewing: switching goes through Exit. `hint`, a line above the button,
 * steps aside while the confirm row is open, which says the same thing.
 */
export function ViewAsButton({ personId, name, hint }: { personId: string; name: string; hint?: string }) {
  const { readOnly } = useViewAs();
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  if (readOnly) return null;

  // A blank stored name still gives the button a name, as NameLink does in People.
  const label = oneLine(name) || UNNAMED_PERSON;
  const start = () =>
    startTransition(async () => {
      let out: ActionResult;
      try {
        out = await startViewAs(personId);
      } catch {
        out = { ok: false, error: START_FAILED };
      }
      if (out.ok) {
        announceViewChange("started");
        goTo("/portal");
        return;
      }
      setAsking(false);
      setResult(out);
    });

  return (
    <div className="inline-block align-top">
      {hint && !asking ? <p className="mb-2 text-sm text-darktext">{hint}</p> : null}
      {asking ? (
        <span role="group" aria-label={`View as ${label}`} className="inline-flex flex-wrap items-center gap-2">
          <span className="text-sm text-darktext">{`See the portal as ${shortName(name)}, read-only, for 30 minutes? It’s recorded in the audit log.`}</span>
          <button type="button" className={PRIMARY} onClick={start} disabled={pending}>
            {pending ? "Please wait…" : "Start"}
          </button>
          <button type="button" className={SECONDARY} onClick={() => setAsking(false)} disabled={pending}>
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          aria-label={`View as ${label}`}
          className={`${SECONDARY} whitespace-nowrap`}
          onClick={() => {
            setResult(null);
            setAsking(true);
          }}
        >
          View as
        </button>
      )}
      {result ? (
        <div className="mt-2 max-w-sm">
          <FormMessage result={result} />
        </div>
      ) : null}
    </div>
  );
}
