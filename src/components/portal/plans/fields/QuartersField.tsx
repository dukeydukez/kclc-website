"use client";

import { SUPPORT_TEAMS, type Quarter } from "@/lib/portal/plans/content";
import { PartsField } from "./PartsField";

/** One quarter of the delivery calendar: its milestones and the teams it needs. */
export function QuartersField({ questionId, label, value, onChange }: { questionId: string; label: string; value: Quarter | undefined; onChange: (v: Quarter) => void }) {
  return <PartsField questionId={questionId} label={label} value={value} choices={SUPPORT_TEAMS} onChange={(v) => onChange(v as Quarter)} />;
}
