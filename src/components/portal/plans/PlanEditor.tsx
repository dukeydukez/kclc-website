"use client";

// The 2027 plan editor for a ministry's members, and for an admin who chose to
// enter a ministry's plan from its Word form (`entering`; a banner says so). It owns the answers once it
// mounts: a save only hands back the new revision, and a server re-render
// (after submit) never replaces what's being typed. Each section's status is
// spelled out in words, never shown by colour alone.
import { useEffect, useMemo, useRef, useState } from "react";
import { savePlanDraft, submitPlan } from "@/lib/portal/plans/actions";
import { type PlanContent, planContentSchema } from "@/lib/portal/plans/content";
import type { PlanDetail } from "@/lib/portal/plans/detail";
import { GENERIC } from "@/lib/portal/calendar/errors";
import { CONFLICT } from "@/lib/portal/plans/errors";
import { PLAN_SECTIONS, type SectionKey } from "@/lib/portal/plans/questions";
import { type MissingAnswer, readiness, sectionHasAnswers } from "@/lib/portal/plans/readiness";
import { DRAFT_LABEL, planLabel } from "@/lib/portal/plans/view";
import { INPUT, PRIMARY, SECONDARY } from "../admin/format";
import { Alert, Badge, RING, pageClass } from "../ui";
import { fieldDomId } from "./fields/controls";
import { PlanViewTabs } from "./PlanViewTabs";
import { SectionForm } from "./SectionForm";
import { SubmitPanel } from "./SubmitPanel";
import { type AutosaveState, type DeviceCopy, type SaveDraft, clearDeviceCopy, readDeviceCopy, useAutosave } from "./useAutosave";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

export const RESTORE_OFFER = "Restore what you typed on this device?";
export const STALE_HEADING = "Someone saved this plan after you.";
export const STALE_BODY = "Your device has a copy of what you typed. Restoring it replaces their changes.";
export const NOT_SAVED = "Not saved. Check your connection; your text is kept on this device.";
export const enteringBanner = (ministry: string) => `You’re entering this plan for ${ministry} from their Word form.`;

const headingId = (key: SectionKey) => `section-${PLAN_SECTIONS.find((s) => s.key === key)?.number}-title`;

/** Focuses a field, or the section heading when the field isn't there (a list with no items yet). */
function focusById(id: string, section: SectionKey) {
  const target = document.getElementById(id) ?? document.getElementById(headingId(section));
  target?.focus();
  target?.scrollIntoView?.({ block: "center" });
}

/** Open answers in words; a section with none reads Optional until something in it is answered. */
const sectionStatus = (open: number, answered: boolean) => (open > 0 ? `${open} to answer` : answered ? "Done" : "Optional");
const reloadPage = () => window.location.reload();

/** Same answers, whatever the key order; keys holding `undefined` count as absent, as they do once saved. */
function sameAnswers(a: unknown, b: unknown): boolean {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, canonical((v as Record<string, unknown>)[k])]),
          )
        : v;
  return JSON.stringify(canonical(JSON.parse(JSON.stringify(a ?? null)))) === JSON.stringify(canonical(JSON.parse(JSON.stringify(b ?? null))));
}

/** A refusal's own copy (Final, too long, not yours); the connection line when the save never got an answer. */
/**
 * Reload re-reads the saved plan. Nothing typed is lost: every change is on this
 * device, and the reloaded editor offers it back against the newer save.
 */
function SaveLine({ state, error, onReload }: { state: AutosaveState; error?: string; onReload: () => void }) {
  if (state === "conflict")
    return (
      <Alert>
        <span className="flex flex-col items-start gap-3">
          <span>{CONFLICT}</span>
          <button type="button" className={PRIMARY} onClick={onReload}>
            Reload
          </button>
        </span>
      </Alert>
    );
  if (state === "error") return <Alert>{error && error !== GENERIC ? error : NOT_SAVED}</Alert>;
  return (
    <p role="status" className="min-h-5 text-sm text-subtext">
      {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : ""}
    </p>
  );
}

function SectionNav({
  active,
  openBySection,
  content,
  onPick,
}: {
  active: SectionKey;
  openBySection: ReadonlyMap<number, number>;
  content: PlanContent;
  onPick: (key: SectionKey) => void;
}) {
  return (
    <>
      <div className="md:hidden">
        <label htmlFor="plan-section" className="text-xs font-semibold text-navy">
          Section
        </label>
        <select id="plan-section" className={`${INPUT} mt-1 w-full`} value={active} onChange={(e) => onPick(e.target.value as SectionKey)}>
          {PLAN_SECTIONS.map((s) => (
            <option key={s.key} value={s.key}>
              {`${s.number}. ${s.title} (${sectionStatus(openBySection.get(s.number) ?? 0, sectionHasAnswers(s, content))})`}
            </option>
          ))}
        </select>
      </div>
      <nav aria-label="Plan sections" className="hidden md:block">
        <ol className="flex flex-col gap-1">
          {PLAN_SECTIONS.map((s) => {
            const open = openBySection.get(s.number) ?? 0;
            const status = sectionStatus(open, sectionHasAnswers(s, content));
            const current = s.key === active;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  onClick={() => onPick(s.key)}
                  className={`flex min-h-11 w-full flex-col items-start rounded px-3 py-2 text-left text-sm ${RING} focus-visible:outline-navy ${
                    current ? "bg-navy text-white" : "text-darktext hover:bg-offwhite"
                  }`}
                >
                  <span className="font-semibold">
                    {s.number}. {s.title}
                  </span>
                  <span className={current ? "text-white" : open > 0 ? "text-burgundy" : status === "Done" ? "text-navy" : "text-subtext"}>{status}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}

/** `save` and `submit` default to the server actions; the dev preview passes stubs so it never calls the server. */
export function PlanEditor({
  plan,
  entering = false,
  save = savePlanDraft,
  submit: submitDraft = submitPlan,
  reload = reloadPage,
}: {
  plan: PlanDetail;
  entering?: boolean;
  save?: SaveDraft;
  submit?: typeof submitPlan;
  /** Re-reads the saved plan after a conflict. */
  reload?: () => void;
}) {
  // While viewing as someone the answers never change, so nothing autosaves, nothing is kept on
  // this device and Submit stays off. The fields still show the person's saved plan.
  const { readOnly, firstName } = useViewAs();
  const [content, setContent] = useState<PlanContent>(plan.content);
  // Bumped on restore, so list fields start over from the restored answers.
  const [formKey, setFormKey] = useState(0);
  const [active, setActive] = useState<SectionKey>(PLAN_SECTIONS[0].key);
  const [offer, setOffer] = useState<DeviceCopy | null>(null);
  // The copy was typed against an older revision: restoring it would replace someone else's save.
  const staleOffer = offer !== null && offer.revision !== plan.revision;
  const keepSavedRef = useRef<HTMLButtonElement>(null);
  // Where focus goes once the picked section has rendered.
  const pendingFocus = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [submitMessage, setSubmitMessage] = useState<string>();
  // A save has landed since this page loaded or since the last submit: the database
  // has moved a plan that was with reviewers to Revising, though the props still say otherwise.
  const [savedSinceSubmit, setSavedSinceSubmit] = useState(false);
  const userId = plan.viewer.id;
  const autosave = useAutosave({
    userId,
    ministryId: plan.ministryId,
    revision: plan.revision,
    content,
    save,
    onSaved: () => setSavedSinceSubmit(true),
  });

  // Read this device's copy after mounting (storage isn't there on the server). Offer it
  // only when its answers differ from the saved draft: clocks on two machines can't decide that.
  useEffect(() => {
    if (readOnly) return;
    const copy = readDeviceCopy(userId, plan.ministryId);
    if (!copy) return;
    if (sameAnswers(copy.content, plan.content)) return clearDeviceCopy(userId, plan.ministryId);
    // A one-off read of an external store on mount; later server props never re-seed the editor.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOffer(copy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // The safe choice gets focus first when the copy would replace a newer save.
  useEffect(() => {
    if (staleOffer) keepSavedRef.current?.focus();
  }, [staleOffer]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    focusById(pendingFocus.current, active);
    pendingFocus.current = null;
  });

  const ready = useMemo(() => readiness(content), [content]);
  const openBySection = useMemo(() => {
    const counts = new Map<number, number>();
    for (const m of ready.missing) counts.set(m.section, (counts.get(m.section) ?? 0) + 1);
    return counts;
  }, [ready]);
  const section = PLAN_SECTIONS.find((s) => s.key === active) ?? PLAN_SECTIONS[0];
  const reviewState = plan.reviewState === "with_reviewers" && savedSinceSubmit ? "revising" : plan.reviewState;
  const label = planLabel(plan.round, reviewState, Boolean(plan.draftSavedAt) || savedSinceSubmit);
  // The viewer flags without their "not with reviewers" clause, so a save after a submit re-enables Submit.
  const submitter = entering ? plan.viewer.canEnter : plan.viewer.canEdit && plan.viewer.submitsPlan;
  const canSubmit =
    !readOnly && ((entering ? plan.viewer.canSubmitAsEntry : plan.viewer.canSubmit) || (submitter && reviewState !== "with_reviewers"));

  // The first edit puts the restore offer away: restoring after it would replace newer typing.
  // The device copy stays, and the next change rewrites it.
  const onAnswer = (questionId: string, value: unknown) => {
    if (readOnly) return;
    setOffer(null);
    setContent((c) => ({ ...c, [questionId]: value }));
  };

  const restore = () => {
    const parsed = offer ? planContentSchema.safeParse(offer.content) : null;
    if (parsed?.success) {
      setContent(parsed.data);
      setFormKey((k) => k + 1);
    }
    setOffer(null);
  };
  const discard = () => {
    clearDeviceCopy(userId, plan.ministryId);
    setOffer(null);
  };

  /** Shows the section, then moves focus to `id` once it's on the page. */
  const goTo = (key: SectionKey, id: string) => {
    if (key === active) return focusById(id, key);
    pendingFocus.current = id;
    setActive(key);
  };
  const jump = (m: MissingAnswer) => {
    const target = PLAN_SECTIONS.find((s) => s.number === m.section);
    if (target) goTo(target.key, fieldDomId(m.questionId));
  };
  const pick = (key: SectionKey) => goTo(key, headingId(key));

  const submit = async () => {
    setPending(true);
    setSubmitError(undefined);
    setSubmitMessage(undefined);
    try {
      const saved = await autosave.flush();
      if (!saved.ok) return; // The save line already says why.
      const out = await submitDraft({ ministryId: plan.ministryId, revision: saved.revision });
      if (!out.ok && "conflict" in out && out.conflict) autosave.markConflict();
      else if (!out.ok) setSubmitError(out.error);
      else {
        setSavedSinceSubmit(false);
        setSubmitMessage(out.message);
      }
    } finally {
      setPending(false);
    }
  };

  const nextSection = PLAN_SECTIONS[PLAN_SECTIONS.indexOf(section) + 1];

  return (
    <div className={pageClass()}>
      <header className="mb-6 flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">2027 ministry plan</p>
        <h1 className="font-[family-name:var(--font-display)] text-3xl text-balance text-navy">{plan.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={label === DRAFT_LABEL ? "gold" : "neutral"}>{label}</Badge>
        </div>
        {plan.dates.lines.length > 0 ? <p className="text-sm text-subtext">{plan.dates.lines.join(" · ")}</p> : null}
        <SaveLine state={autosave.state} error={autosave.error} onReload={reload} />
      </header>

      {plan.latestSnapshot && !entering ? (
        <div className="mb-6">
          <PlanViewTabs ministryId={plan.ministryId} current="edit" />
        </div>
      ) : null}

      <ReadOnlyNote firstName={firstName} className="mb-6" />

      {entering ? (
        <p role="note" className="mb-6 rounded-lg border border-gold/60 bg-gold/10 px-4 py-3 text-sm font-semibold text-pretty text-navy">
          {enteringBanner(plan.name)}
        </p>
      ) : null}

      {offer && staleOffer ? (
        <div role="region" aria-labelledby="restore-stale" className="mb-6 flex flex-col gap-3 rounded-lg border border-burgundy/30 bg-burgundy/5 px-4 py-3">
          <div>
            <p id="restore-stale" className="text-sm font-semibold text-navy">
              {STALE_HEADING}
            </p>
            <p className="mt-1 max-w-[56ch] text-sm text-darktext">{STALE_BODY}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button ref={keepSavedRef} type="button" className={PRIMARY} onClick={discard}>
              Keep the saved plan
            </button>
            <button type="button" className={SECONDARY} onClick={restore}>
              Replace with my copy
            </button>
          </div>
        </div>
      ) : offer ? (
        <div role="region" aria-label="Restore" className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-gold/60 bg-gold/10 px-4 py-3">
          <p className="text-sm font-semibold text-navy">{RESTORE_OFFER}</p>
          <button type="button" className={PRIMARY} onClick={restore}>
            Restore
          </button>
          <button type="button" className={SECONDARY} onClick={discard}>
            Discard
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
        <SectionNav active={active} openBySection={openBySection} content={content} onPick={pick} />
        <div className="flex min-w-0 flex-col gap-6">
          <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
            {/* While viewing as someone, every field and list button is disabled: nothing typed would be kept. */}
            <fieldset disabled={readOnly} className="contents">
              <SectionForm key={`${formKey}-${section.key}`} section={section} content={content} onAnswer={onAnswer} />
            </fieldset>
            {nextSection ? (
              <div className="mt-6 border-t border-silver/70 pt-4">
                <button type="button" className={SECONDARY} onClick={() => pick(nextSection.key)}>
                  Next: {nextSection.title}
                </button>
              </div>
            ) : null}
          </div>
          <SubmitPanel
            round={plan.round}
            submitter={plan.viewer.submitsPlan}
            canSubmit={canSubmit && autosave.state !== "conflict"}
            missing={ready.missing}
            pending={pending}
            error={submitError}
            message={submitMessage}
            onJump={jump}
            onSubmit={submit}
          />
        </div>
      </div>
    </div>
  );
}
