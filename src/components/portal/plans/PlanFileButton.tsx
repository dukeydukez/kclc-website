"use client";

// LEGACY: the link to a ministry's plan file on the old tracker board. The
// status and file editor that sat beside it went with updatePlan; the board is
// read-only until the 2027 plan pages replace it.
import { useState, useTransition } from "react";
import { downloadUrl } from "@/lib/portal/files/actions";
import type { PlanFile } from "@/lib/portal/plans/legacy-view";
import { Button } from "../ui";

/**
 * Opens the plan file with a fresh signed link. Preview: does nothing. Shows the
 * file's name, or with `open` a short "Open" whose spoken name adds the file.
 */
export function PlanFileButton({ file, preview, open: short }: { file: PlanFile; preview?: boolean; open?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function open() {
    if (preview) return;
    setError(null);
    startTransition(async () => {
      const out = await downloadUrl(file.id);
      if (out.ok) window.location.assign(out.url);
      else setError(out.error);
    });
  }

  return (
    <span className="inline-flex flex-col items-start">
      <Button
        variant="quiet"
        disabled={pending}
        onClick={open}
        aria-label={short ? `Open ${file.name}` : `Download ${file.name}`}
        className="text-left text-balance [overflow-wrap:anywhere]"
      >
        {short ? "Open" : file.name}
      </Button>
      {error ? (
        <span role="alert" className="text-sm text-burgundy">
          {error}
        </span>
      ) : null}
    </span>
  );
}
