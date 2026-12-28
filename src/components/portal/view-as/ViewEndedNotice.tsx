"use client";

import { useEffect, useState } from "react";
import { forgetEndedView, peekEndedView } from "./ended";

const FALLBACK = "View as ended after 30 minutes.";
const named = (name: string) => `Viewing as ${name} ended after 30 minutes.`;

/**
 * Shown once, on the load where a view ran out: the admin is back in their own
 * portal. Names the person when the banner noted them before its reload. The
 * line fills in after mount (storage is client-only), so the status region
 * announces it once.
 */
export function ViewEndedNotice() {
  const [open, setOpen] = useState(true);
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => {
    const name = peekEndedView();
    // Storage exists only in the browser, after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLine(name ? named(name) : FALLBACK);
  }, []);
  if (!open) return null;
  return (
    <div className="px-4 pt-4 lg:px-8">
      <div
        role="status"
        className="flex min-h-[3.25rem] items-center justify-between gap-3 rounded border border-l-4 border-line border-l-burgundy bg-white px-4 py-1 text-sm text-darktext shadow-sm"
      >
        <p>{line}</p>
        <button
          type="button"
          className="inline-flex min-h-11 items-center rounded px-2 font-semibold text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
          onClick={() => {
            forgetEndedView();
            setOpen(false);
          }}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
