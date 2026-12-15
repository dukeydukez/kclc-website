"use client";

import type { Goal } from "@/lib/portal/plans/content";
import { PartsField } from "./PartsField";

/** One of the top three goals: the goal, how it's measured, and its target date. */
export function GoalsField({ questionId, label, value, onChange }: { questionId: string; label: string; value: Goal | undefined; onChange: (v: Goal) => void }) {
  return <PartsField questionId={questionId} label={label} value={value} onChange={(v) => onChange(v as Goal)} />;
}
