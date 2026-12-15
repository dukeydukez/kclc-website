"use client";

// One section of the plan: only the questions its branches show. Answers a
// branch hides stay in the draft, so switching the branch back brings them back.
import type { BudgetLine, EventCard, Goal, Measure, PlanContent, Quarter } from "@/lib/portal/plans/content";
import { type PlanSection, type Question, visibleQuestions } from "@/lib/portal/plans/questions";
import { BudgetLinesField } from "./fields/BudgetLinesField";
import { ChoiceControl, ConfirmControl, DateControl, LongControl, MultiControl, TextControl, fieldDomId } from "./fields/controls";
import { EventCardsField } from "./fields/EventCardsField";
import { GoalsField } from "./fields/GoalsField";
import { MeasuresField } from "./fields/MeasuresField";
import { QuartersField } from "./fields/QuartersField";

type Answers = Record<string, unknown>;

function QuestionField({ q, content, set }: { q: Question; content: PlanContent; set: (id: string, value: unknown) => void }) {
  const value = (content as Answers)[q.id];
  const id = fieldDomId(q.id);
  const text = typeof value === "string" ? value : undefined;
  const onText = (v: string) => set(q.id, v);
  switch (q.kind) {
    case "long":
      return <LongControl id={id} label={q.label} help={q.help} value={text} onChange={onText} />;
    case "date":
      return <DateControl id={id} label={q.label} help={q.help} value={text} onChange={onText} />;
    case "choice":
      return <ChoiceControl id={id} label={q.label} help={q.help} value={text} choices={q.choices ?? []} onChange={onText} />;
    case "multi":
      return <MultiControl id={id} label={q.label} help={q.help} value={value as string[] | undefined} choices={q.choices ?? []} onChange={(v) => set(q.id, v)} />;
    case "confirm":
      return <ConfirmControl id={id} label={q.label} value={value as boolean | undefined} onChange={(v) => set(q.id, v)} />;
    case "goals":
      return <GoalsField questionId={q.id} label={q.label} value={value as Goal | undefined} onChange={(v) => set(q.id, v)} />;
    case "quarters":
      return <QuartersField questionId={q.id} label={q.label} value={value as Quarter | undefined} onChange={(v) => set(q.id, v)} />;
    case "measures":
      return <MeasuresField questionId={q.id} label={q.label} value={value as Measure | undefined} onChange={(v) => set(q.id, v)} />;
    case "budgetLines":
      return <BudgetLinesField id={q.id} label={q.label} help={q.help} lines={(value as BudgetLine[] | undefined) ?? []} onChange={(v) => set(q.id, v)} />;
    case "eventCards":
      return <EventCardsField id={q.id} label={q.label} help={q.help} cards={(value as EventCard[] | undefined) ?? []} onChange={(v) => set(q.id, v)} />;
    default:
      return <TextControl id={id} label={q.label} help={q.help} value={text} onChange={onText} />;
  }
}

export function SectionForm({
  section,
  content,
  onAnswer,
}: {
  section: PlanSection;
  content: PlanContent;
  onAnswer: (questionId: string, value: unknown) => void;
}) {
  return (
    <section aria-labelledby={`section-${section.number}-title`} className="flex flex-col gap-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Section {section.number}</p>
        <h2 id={`section-${section.number}-title`} tabIndex={-1} className="font-[family-name:var(--font-display)] text-2xl focus:outline-none text-balance text-navy">
          {section.title}
        </h2>
        {section.intro ? <p className="mt-1 max-w-[56ch] text-sm text-subtext">{section.intro}</p> : null}
      </header>
      {visibleQuestions(section, content).map((q) => (
        <QuestionField key={q.id} q={q} content={content} set={onAnswer} />
      ))}
    </section>
  );
}
