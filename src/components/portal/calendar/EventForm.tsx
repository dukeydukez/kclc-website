"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { checkEvent, saveEvent, type EventCheck } from "@/lib/portal/calendar/actions";
import { eventInputFromForm } from "@/lib/portal/calendar/schema";
import type { FormSetup } from "@/lib/portal/calendar/screen";
import { Alert, buttonClass } from "../ui";
import { ClashWarning } from "./ClashWarning";
import { LEAD_TIME_NOTE } from "./EventBadges";
import { EventFormFields } from "./EventFormFields";

const WARNINGS_ID = "event-warnings";

type Props = {
  setup: FormSetup;
  /** Dev preview only: show these results and never call the server. */
  preview?: { check?: EventCheck; errors?: Record<string, string>; error?: string };
};

const hasWarnings = (c: EventCheck) => c.groups.length > 0 || c.incomplete || c.leadTime;

/**
 * Propose or edit an event. The first submit runs the clash, lead-time and
 * blackout checks; warnings never block, so the button then reads
 * "Submit anyway". A blackout date is a field error the save would refuse.
 */
export function EventForm({ setup, preview }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [check, setCheck] = useState<EventCheck | null>(preview?.check ?? null);
  const [ackFor, setAckFor] = useState<string | null>(preview?.check ? "preview" : null);
  const [errors, setErrors] = useState<Record<string, string>>(preview?.errors ?? preview?.check?.blackout ?? {});
  const [error, setError] = useState<string | null>(preview?.error ?? null);
  const leadership = setup.allowLeadershipVisibility;
  const editing = setup.eventId !== null;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preview) return;
    const fields = eventInputFromForm(new FormData(e.currentTarget));
    const signature = JSON.stringify(fields);
    const input = setup.eventId ? { ...fields, eventId: setup.eventId } : fields;
    startTransition(async () => {
      setError(null);
      if (ackFor !== signature) {
        const result = await checkEvent(input);
        setCheck(result);
        if (result.blackout) {
          setErrors(result.blackout);
          setAckFor(null);
          document.getElementById(Object.keys(result.blackout)[0])?.focus();
          return;
        }
        setErrors({});
        if (hasWarnings(result)) {
          setAckFor(signature);
          document.getElementById(WARNINGS_ID)?.focus();
          return;
        }
      }
      const saved = await saveEvent(input);
      if (saved.ok) {
        router.push(`/portal/calendar/${saved.id}`);
        return;
      }
      setErrors(saved.fieldErrors ?? {});
      setError(saved.error);
      setAckFor(null);
    });
  }

  const showWarnings = check !== null && hasWarnings(check);
  const warned = showWarnings && ackFor !== null && !check?.blackout;
  const label = pending
    ? "Checking…"
    : warned
      ? "Submit anyway"
      : editing
        ? "Save changes"
        : leadership
          ? "Add to calendar"
          : "Submit for approval";

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6" aria-describedby={showWarnings ? WARNINGS_ID : undefined}>
      {setup.resetsApproval ? (
        <p className="rounded-md border border-line bg-offwhite px-4 py-3 text-sm text-darktext">
          This event is confirmed. Changing the date, time or place sends it back to Leadership for approval.
        </p>
      ) : null}
      {error ? <Alert>{error}</Alert> : null}
      <EventFormFields setup={setup} errors={errors} />
      {showWarnings && check ? (
        <div id={WARNINGS_ID} tabIndex={-1} className="space-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" aria-live="polite">
          <ClashWarning groups={check.groups} incomplete={check.incomplete} linkEvents={false} />
          {check.leadTime ? (
            <p className="rounded-md border border-gold bg-gold/10 px-4 py-3 text-sm text-navy">{LEAD_TIME_NOTE}</p>
          ) : null}
          {check.groups.length > 0 ? null : (
            <p className="text-sm text-subtext">
              {leadership ? "You can still save it." : "You can still submit. Leadership sees these notes when they review it."}
            </p>
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass("primary", "min-h-11")}>
          {label}
        </button>
        <a href={editing ? `/portal/calendar/${setup.eventId}` : "/portal/calendar"} className={buttonClass("quiet", "min-h-11")}>
          Cancel
        </a>
      </div>
    </form>
  );
}
