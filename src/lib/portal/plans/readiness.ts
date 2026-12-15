// What a lead must answer before submitting, and what a submitted snapshot keeps.
// Submit needs exactly Patrick's "Yes" questions, plus his "Conditional" ones
// when their branch applies. Hidden questions are never needed.
import type { PlanContent } from "./content";
import { BUDGET_LINE_FIELDS, EVENT_CARD_FIELDS, PLAN_SECTIONS, QUESTION_PARTS, visibleQuestions, type ItemField, type Question } from "./questions";

export type MissingAnswer = {
  section: number;
  /** The question id, or `id.part` / `id.index.field` for a part of a list or group. */
  questionId: string;
  label: string;
};

export type Readiness = { ready: boolean; missing: MissingAnswer[] };

/** Text that isn't blank, a number, a choice, a ticked box or a non-empty list. */
function answered(value: unknown): boolean {
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null;
}

function isRequired(q: Question, c: PlanContent): boolean {
  if (q.required === "yes") return true;
  if (q.required === "no") return false;
  return q.required.when(c);
}

function answerOf(c: PlanContent, id: string): unknown {
  return (c as Record<string, unknown>)[id];
}

/** Each listed item (budget line or event card) needs its required fields. */
function missingInItems<K extends string>(
  q: Question,
  items: readonly Partial<Record<K, unknown>>[] | undefined,
  fields: readonly ItemField<K>[],
  itemName: string,
): { questionId: string; label: string }[] {
  if (!items || items.length === 0) return [{ questionId: q.id, label: q.label }];
  return items.flatMap((item, i) =>
    fields
      .filter((f) => f.required && !answered(item[f.key]))
      .map((f) => ({ questionId: `${q.id}.${i}.${f.key}`, label: `${itemName} ${i + 1}: ${f.label}` })),
  );
}

function missingFor(q: Question, c: PlanContent): { questionId: string; label: string }[] {
  const value = answerOf(c, q.id);
  if (q.kind === "budgetLines") return missingInItems(q, c.budgetLines, BUDGET_LINE_FIELDS, "Budget line");
  if (q.kind === "eventCards") return missingInItems(q, c.eventCards, EVENT_CARD_FIELDS, "Event");
  const parts = QUESTION_PARTS[q.id];
  if (parts) {
    const group = (value ?? {}) as Record<string, unknown>;
    return parts
      .filter((p) => p.required && !answered(group[p.key]))
      .map((p) => ({ questionId: `${q.id}.${p.key}`, label: p.missingLabel ?? p.label }));
  }
  return answered(value) ? [] : [{ questionId: q.id, label: q.label }];
}

/** Whether the plan can be submitted, and what's still to answer, in Patrick's order. */
export function readiness(c: PlanContent): Readiness {
  const missing = PLAN_SECTIONS.flatMap((section) =>
    visibleQuestions(section, c)
      .filter((q) => isRequired(q, c))
      .flatMap((q) => missingFor(q, c).map((m) => ({ section: section.number, ...m }))),
  );
  return { ready: missing.length === 0, missing };
}

/**
 * A copy of the plan without the answers a branch hides (spending No drops the
 * budget lines, and so on). Used for the snapshot at submit; the draft itself
 * keeps every answer in case the lead switches the branch back.
 */
export function pruneHidden(c: PlanContent): PlanContent {
  const hidden = new Set(
    PLAN_SECTIONS.flatMap((s) => s.questions)
      .filter((q) => q.showWhen && !q.showWhen(c))
      .map((q) => q.id),
  );
  return Object.fromEntries(Object.entries(c).filter(([key]) => !hidden.has(key))) as PlanContent;
}
