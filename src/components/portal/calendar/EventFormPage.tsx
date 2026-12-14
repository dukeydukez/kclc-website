import Link from "next/link";
import type { EventCheck } from "@/lib/portal/calendar/actions";
import type { FormSetup } from "@/lib/portal/calendar/screen";
import { EventForm } from "./EventForm";

/** The propose and edit pages, shared with the dev preview. */
export function EventFormPage({ setup, preview }: { setup: FormSetup; preview?: { check?: EventCheck; errors?: Record<string, string> } }) {
  const editing = setup.eventId !== null;
  const back = editing ? `/portal/calendar/${setup.eventId}` : "/portal/calendar";
  const leadership = setup.allowLeadershipVisibility;
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <div className="max-w-3xl">
        <p className="mb-4">
          <Link href={back} className="inline-flex min-h-11 items-center rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy">
            <span aria-hidden="true">←&nbsp;</span>
            {editing ? "Back to the event" : "Back to the calendar"}
          </Link>
        </p>
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff calendar</p>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">
            {editing ? "Edit event" : leadership ? "Add an event" : "Propose an event"}
          </h1>
          {editing || leadership ? null : (
            <p className="mt-2 text-darktext">Leadership reviews every proposal. We’ll email you when it’s approved.</p>
          )}
        </header>
        <div className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 sm:p-8">
          <EventForm setup={setup} preview={preview} />
        </div>
      </div>
    </div>
  );
}
