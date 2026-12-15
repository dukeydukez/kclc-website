"use client";

import { REVIEW_FREQUENCIES, type Measure } from "@/lib/portal/plans/content";
import { PartsField } from "./PartsField";

/** A reporting measure: the target, how often it's reviewed, and who owns it. */
export function MeasuresField({ questionId, label, value, onChange }: { questionId: string; label: string; value: Measure | undefined; onChange: (v: Measure) => void }) {
  return <PartsField questionId={questionId} label={label} value={value} choices={REVIEW_FREQUENCIES} onChange={(v) => onChange(v as Measure)} />;
}
