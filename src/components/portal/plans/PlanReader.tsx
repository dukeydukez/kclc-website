"use client";

// The plan reader: the latest submitted snapshot, read-only, section by
// section in Patrick's order, each section's comments beside it (below it on
// phones). Reviewers can switch to the current draft while a plan is being
// revised. Writers reach it as the View submitted plan tab. It also says when
// an admin entered the round from the Word form, offers an admin at aal2 the
// Enter from Word form link, and asks an admin at aal1 to finish two-step
// sign-in first. A Final plan is locked: the banner shows and nothing takes a
// comment.
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { type PlanContent, budgetTotalCents } from "@/lib/portal/plans/content";
import type { PlanDetail } from "@/lib/portal/plans/detail";
import { LOCKED } from "@/lib/portal/plans/errors";
import { formatDollars } from "@/lib/portal/plans/money";
import {
  BUDGET_LINE_FIELDS,
  EVENT_CARD_FIELDS,
  type ItemField,
  PLAN_SECTIONS,
  type PlanSection,
  QUESTION_PARTS,
  type Question,
  visibleQuestions,
} from "@/lib/portal/plans/questions";
import { planReviewStateLabel, planStatusLabel } from "@/lib/portal/plans/statuses";
import { formatDay, formatStamp } from "../admin/format";
import { Badge, Button, EmptyState, pageClass } from "../ui";
import { BUDGET_NOTE } from "./fields/BudgetLinesField";
import { FinalPanel } from "./FinalPanel";
import { SectionComments } from "./SectionComments";

export const enteredLine = (name: string) => `Entered by ${name} from the Word form`;
export const ENTER_NEEDS_AAL2 = "Finish two-step sign-in to enter this plan from its Word form.";
export const VIEW_DRAFT = "View current draft";
export const NOT_SUBMITTED = "This plan hasn’t been submitted yet.";

const LINK =
  "text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const planHref = (ministryId: string) => `/portal/plans/${ministryId}`;
const verifyHref = (ministryId: string) => `/portal/security/verify?next=${encodeURIComponent(planHref(ministryId))}`;
const monthName = (m: number) => new Intl.DateTimeFormat("en-CA", { month: "long", timeZone: "UTC" }).format(Date.UTC(2027, m - 1, 1));

type Answers = Readonly<Record<string, unknown>>;

/** Edit draft and View submitted plan, for a writer once the plan has a snapshot. */
export function PlanViewTabs({ ministryId, current }: { ministryId: string; current: "edit" | "read" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${
        on ? "border-navy text-navy" : "border-transparent text-subtext hover:text-navy"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Plan views" className="flex gap-2 border-b border-silver/70">
      {tab(planHref(ministryId), "Edit draft", current === "edit")}
      {tab(`${planHref(ministryId)}?mode=submitted`, "View submitted plan", current === "read")}
    </nav>
  );
}

const NONE = <span className="text-subtext">No answer</span>;

function Text({ value }: { value: unknown }) {
  if (Array.isArray(value)) return value.length > 0 ? <>{value.join(", ")}</> : NONE;
  if (typeof value !== "string" || value.trim() === "") return NONE;
  return <span className="whitespace-pre-line">{value}</span>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-semibold text-navy">{label}</dt>
      <dd className="text-sm text-pretty text-darktext">{children}</dd>
    </div>
  );
}

function ItemValue<K extends string>({ field, item }: { field: ItemField<K>; item: Answers }) {
  const value = item[field.key];
  if (field.kind === "money") return typeof value === "number" ? <>{formatDollars(value)}</> : NONE;
  if (field.kind === "month") return typeof value === "number" ? <>{monthName(value)}</> : NONE;
  return <Text value={value} />;
}

function Items<K extends string>({ items, fields, title }: { items: readonly Answers[]; fields: readonly ItemField<K>[]; title: (i: number) => string }) {
  if (items.length === 0) return NONE;
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item, i) => (
        <li key={i} className="rounded border border-silver/70 p-3">
          <p className="mb-2 text-sm font-semibold text-navy">{title(i)}</p>
          <dl className="grid gap-2 sm:grid-cols-2">
            {fields.map((f) => (
              <Row key={f.key} label={f.label}>
                <ItemValue field={f} item={item} />
              </Row>
            ))}
          </dl>
        </li>
      ))}
    </ol>
  );
}

function Answer({ question, content }: { question: Question; content: PlanContent }) {
  const answers = content as Answers;
  const value = answers[question.id];
  switch (question.kind) {
    case "date":
      return typeof value === "string" && value ? <>{formatDay(value)}</> : NONE;
    case "confirm":
      return value === true ? <>Confirmed</> : NONE;
    case "goals":
    case "quarters":
    case "measures": {
      const parts = (value ?? {}) as Answers;
      return (
        <dl className="flex flex-col gap-2 border-l-2 border-silver pl-3">
          {(QUESTION_PARTS[question.id] ?? []).map((p) => (
            <Row key={p.key} label={p.label}>
              <Text value={parts[p.key]} />
            </Row>
          ))}
        </dl>
      );
    }
    case "budgetLines":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-subtext">{BUDGET_NOTE}</p>
          <Items items={content.budgetLines ?? []} fields={BUDGET_LINE_FIELDS} title={(i) => `Budget line ${i + 1}`} />
          <p className="text-sm font-semibold text-navy">
            Total: <span>{formatDollars(budgetTotalCents(content))}</span>
          </p>
        </div>
      );
    case "eventCards":
      return <Items items={content.eventCards ?? []} fields={EVENT_CARD_FIELDS} title={(i) => `Event ${i + 1}`} />;
    default:
      return <Text value={value} />;
  }
}

function SectionAnswers({ section, content }: { section: PlanSection; content: PlanContent }) {
  return (
    <dl className="flex flex-col gap-4">
      {visibleQuestions(section, content).map((q) => (
        <Row key={q.id} label={q.label}>
          <Answer question={q} content={content} />
        </Row>
      ))}
    </dl>
  );
}

export function PlanReader({ plan }: { plan: PlanDetail }) {
  const [showDraft, setShowDraft] = useState(false);
  const { viewer, latestSnapshot: snapshot } = plan;
  const locked = plan.round === "final";
  const draftToggle = Boolean(snapshot) && viewer.canReview && plan.reviewState === "revising";
  const content = draftToggle && showDraft ? plan.content : snapshot?.content;
  const isLead = viewer.leadIds.includes(viewer.id);

  const comments = (section: number, label: string) => (
    <SectionComments
      ministryId={plan.ministryId}
      section={section}
      label={label}
      comments={plan.comments.filter((c) => c.section === section)}
      snapshotId={snapshot?.id ?? null}
      viewerId={viewer.id}
      isLead={isLead}
      canComment={viewer.canReview || viewer.canEdit}
      canNote={viewer.canReview}
      locked={locked}
    />
  );

  return (
    <div className={pageClass()}>
      <header className="mb-6 flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">2027 ministry plan</p>
        <h1 className="font-[family-name:var(--font-display)] text-3xl text-balance text-navy">{plan.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{planStatusLabel(plan.round)}</Badge>
          {locked ? null : <Badge tone="neutral">{planReviewStateLabel(plan.reviewState)}</Badge>}
        </div>
        {plan.dates.lines.length > 0 ? <p className="text-sm text-subtext">{plan.dates.lines.join(" · ")}</p> : null}
        {snapshot ? (
          <p className="text-sm text-subtext">
            {planStatusLabel(snapshot.round)} plan submitted {formatStamp(snapshot.submittedAt)}
          </p>
        ) : null}
        {snapshot?.enteredForMinistry ? <p className="text-sm text-subtext">{enteredLine(snapshot.submittedByName)}</p> : null}
        {viewer.canEnter ? (
          <p className="text-sm">
            <Link href={`${planHref(plan.ministryId)}?mode=enter`} className={`inline-flex min-h-11 items-center font-semibold ${LINK}`}>
              Enter from Word form
            </Link>
          </p>
        ) : null}
        {viewer.needsSecondSignIn ? (
          <p className="max-w-[60ch] text-sm text-pretty text-darktext">
            {ENTER_NEEDS_AAL2}{" "}
            <Link href={verifyHref(plan.ministryId)} className={LINK}>
              Verify my code
            </Link>
          </p>
        ) : null}
      </header>

      {viewer.canEdit && snapshot ? (
        <div className="mb-6">
          <PlanViewTabs ministryId={plan.ministryId} current="read" />
        </div>
      ) : null}

      {locked ? (
        <p role="note" className="mb-6 rounded-lg border border-navy/20 bg-offwhite px-4 py-3 text-sm font-semibold text-pretty text-navy">
          {LOCKED}
        </p>
      ) : null}

      <div className="flex flex-col gap-6">
        <FinalPanel ministryId={plan.ministryId} snapshotId={snapshot?.id ?? null} canFinalize={viewer.canFinalize} canReopen={viewer.canReopen} />

        {draftToggle ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" aria-pressed={showDraft} onClick={() => setShowDraft((v) => !v)}>
              {VIEW_DRAFT}
            </Button>
            <p role="status" className="text-sm text-subtext">
              {showDraft ? "Showing the current draft. It hasn’t been submitted." : "Showing the last submitted plan."}
            </p>
          </div>
        ) : null}

        <section aria-labelledby="read-whole-plan" className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
          <h2 id="read-whole-plan" className="mb-4 font-[family-name:var(--font-display)] text-2xl text-navy">
            Whole plan
          </h2>
          {content ? null : (
            <div className="mb-4">
              <EmptyState title={NOT_SUBMITTED} />
            </div>
          )}
          {comments(0, "the whole plan")}
        </section>

        {content
          ? PLAN_SECTIONS.map((s) => (
              <section key={s.key} aria-labelledby={`read-section-${s.number}`} className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
                <h2 id={`read-section-${s.number}`} className="mb-4 font-[family-name:var(--font-display)] text-2xl text-balance text-navy">
                  {s.number}. {s.title}
                </h2>
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
                  <SectionAnswers section={s} content={content} />
                  {comments(s.number, s.title)}
                </div>
              </section>
            ))
          : null}
      </div>
    </div>
  );
}
