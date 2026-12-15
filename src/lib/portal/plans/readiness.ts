// What a lead must answer before submitting, and what a submitted snapshot keeps.
// Submit needs exactly Patrick's "Yes" questions, plus his "Conditional" ones
// when their branch applies. Hidden questions are never needed. A budget line or
// event card that has been started needs its required fields even when the list
// itself is optional (its branch question unanswered): half a line is unfinished.
// A completely blank line or card is ignored, and dropped from the snapshot.
import type { BudgetLine, EventCard, PlanContent } from "./content";
import { BUDGET_LINE_FIELDS, EVENT_CARD_FIELDS, PLAN_SECTIONS, QUESTION_PARTS, visibleQuestions, type ItemField, type PlanSection, type Question } from "./questions";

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

/** A budget line or event card with nothing typed in it. */
function isBlank(item: Record<string, unknown>): boolean {
  return !Object.values(item).some(answered);
}

/** The items of a list question with something typed in them. */
function filled<T extends object>(items: readonly T[] | undefined): T[] {
  return (items ?? []).filter((item) => !isBlank(item as Record<string, unknown>));
}

function isRequired(q: Question, c: PlanContent): boolean {
  if (q.required === "yes") return true;
  if (q.required === "no") return false;
  return q.required.when(c);
}

function answerOf(c: PlanContent, id: string): unknown {
  return (c as Record<string, unknown>)[id];
}

/**
 * Each listed item (budget line or event card) needs its required fields; a list
 * with nothing but blank items is missing. Ids keep each item's place in the list.
 */
function missingInItems<K extends string>(
  q: Question,
  items: readonly Partial<Record<K, unknown>>[] | undefined,
  fields: readonly ItemField<K>[],
  itemName: string,
): { questionId: string; label: string }[] {
  if (filled(items).length === 0) return [{ questionId: q.id, label: q.label }];
  return (items ?? []).flatMap((item, i) =>
    isBlank(item)
      ? []
      : fields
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

/** A budget-line or event-card list with at least one item that isn't blank. */
function hasItems(q: Question, c: PlanContent): boolean {
  if (q.kind === "budgetLines") return filled(c.budgetLines).length > 0;
  if (q.kind === "eventCards") return filled(c.eventCards).length > 0;
  return false;
}

/** Anything typed, chosen or ticked, however deep in a group or list. */
function hasAnswer(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasAnswer);
  if (value && typeof value === "object") return Object.values(value).some(hasAnswer);
  return answered(value);
}

/** Whether anything in the section's showing questions has been answered. */
export function sectionHasAnswers(section: PlanSection, c: PlanContent): boolean {
  return visibleQuestions(section, c).some((q) => hasAnswer(answerOf(c, q.id)));
}

/**
 * Which sections are done, in Patrick's order: something answered, and nothing
 * Submit needs from that section is missing. A section with no required
 * questions counts once it has an answer, so an untouched plan is all false.
 */
export function sectionStatus(c: PlanContent): boolean[] {
  const incomplete = new Set(readiness(c).missing.map((m) => m.section));
  return PLAN_SECTIONS.map((s) => sectionHasAnswers(s, c) && !incomplete.has(s.number));
}

/** How many sections are done (see sectionStatus). */
export function sectionsDone(c: PlanContent): number {
  return sectionStatus(c).filter(Boolean).length;
}

/** Whether the plan can be submitted, and what's still to answer, in Patrick's order. */
export function readiness(c: PlanContent): Readiness {
  const missing = PLAN_SECTIONS.flatMap((section) =>
    visibleQuestions(section, c)
      .filter((q) => isRequired(q, c) || hasItems(q, c))
      .flatMap((q) => missingFor(q, c).map((m) => ({ section: section.number, ...m }))),
  );
  return { ready: missing.length === 0, missing };
}

/**
 * A copy of the plan without the answers an explicit No hides (spending No drops
 * the budget lines, and so on; an unanswered branch question hides nothing), and
 * without completely blank budget lines and event cards. Used for the snapshot at submit; the draft itself
 * keeps every answer in case the lead switches the branch back.
 */
export function pruneHidden(c: PlanContent): PlanContent {
  const hidden = new Set(
    PLAN_SECTIONS.flatMap((s) => s.questions)
      .filter((q) => q.showWhen && !q.showWhen(c))
      .map((q) => q.id),
  );
  const shown = Object.fromEntries(Object.entries(c).filter(([key]) => !hidden.has(key))) as PlanContent;
  return {
    ...shown,
    ...(shown.budgetLines ? { budgetLines: filled<BudgetLine>(shown.budgetLines) } : {}),
    ...(shown.eventCards ? { eventCards: filled<EventCard>(shown.eventCards) } : {}),
  };
}
