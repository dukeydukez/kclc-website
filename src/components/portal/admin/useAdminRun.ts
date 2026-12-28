"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { useViewAs } from "../view-as/ViewAsContext";

/**
 * Runs an admin action in a transition and keeps its last result for display.
 * A preview never runs it, and neither does a read-only view as someone.
 */
export function useAdminRun(preview = false) {
  const { readOnly } = useViewAs();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<ActionResult>, onOk?: () => void) => {
    if (preview || readOnly) return;
    startTransition(async () => {
      const r = await fn();
      setResult(r);
      if (r.ok && onOk) onOk();
    });
  };
  return { result, pending, run };
}
