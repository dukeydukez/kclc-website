"use client";

import { useState } from "react";

/** Shown once, on the load where a view ran out: the admin is back in their own portal. */
export function ViewEndedNotice() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="px-4 pt-4 lg:px-8">
      <div role="status" className="flex items-center justify-between gap-3 rounded border border-line bg-white px-4 py-1 text-sm text-darktext shadow-sm">
        <p>View as ended after 30 minutes.</p>
        <button
          type="button"
          className="inline-flex min-h-11 items-center rounded px-2 font-semibold text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
          onClick={() => setOpen(false)}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
