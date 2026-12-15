"use client";

// A question made of parts (a goal, a quarter, a measure). The parts and their
// labels come from QUESTION_PARTS; each part's id matches the missing list.
import { QUESTION_PARTS } from "@/lib/portal/plans/questions";
import { ChoiceControl, DateControl, LongControl, MultiControl, TextControl, fieldDomId } from "./controls";

type Group = Record<string, unknown>;

export function PartsField({
  questionId,
  label,
  value,
  choices = [],
  onChange,
}: {
  questionId: string;
  label: string;
  value: Group | undefined;
  /** The choices for a part that picks from a list (support teams, review frequency), unless the part has its own. */
  choices?: readonly string[];
  onChange: (v: Group) => void;
}) {
  const group = value ?? {};
  const set = (key: string, v: unknown) => onChange({ ...group, [key]: v });
  return (
    <fieldset className="flex flex-col gap-4 rounded-md border border-silver/70 p-4">
      <legend className="px-1 text-sm font-semibold text-navy">{label}</legend>
      {(QUESTION_PARTS[questionId] ?? []).map((part) => {
        const id = fieldDomId(`${questionId}.${part.key}`);
        const text = typeof group[part.key] === "string" ? (group[part.key] as string) : undefined;
        if (part.kind === "long") return <LongControl key={part.key} id={id} label={part.label} value={text} onChange={(v) => set(part.key, v)} />;
        if (part.kind === "date") return <DateControl key={part.key} id={id} label={part.label} value={text} onChange={(v) => set(part.key, v)} />;
        if (part.kind === "choice")
          return <ChoiceControl key={part.key} id={id} label={part.label} value={text} choices={part.choices ?? choices} onChange={(v) => set(part.key, v)} />;
        if (part.kind === "multi")
          return (
            <MultiControl
              key={part.key}
              id={id}
              label={part.label}
              value={Array.isArray(group[part.key]) ? (group[part.key] as string[]) : undefined}
              choices={choices}
              onChange={(v) => set(part.key, v)}
            />
          );
        return <TextControl key={part.key} id={id} label={part.label} value={text} onChange={(v) => set(part.key, v)} />;
      })}
    </fieldset>
  );
}
