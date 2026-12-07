"use client";

import { formatDeadlineDay, formatSunday } from "@/lib/announcements/schedule";
import { useNextDeadline } from "./useNextDeadline";

export default function AnnouncementsHeader() {
  const next = useNextDeadline(60_000);

  return (
    <section className="bg-navy pb-14 pt-40 sm:pb-16 sm:pt-44">
      <div className="mx-auto max-w-3xl px-5 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">For ministry leaders</p>
        <h1 className="mt-3 text-balance font-display text-4xl font-bold leading-tight text-white sm:text-5xl">
          Get your announcement on the Kingsway stage.
        </h1>
        <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-white/85" aria-live="polite">
          {next ? (
            <>
              Send it by <strong className="text-white">{formatDeadlineDay(next.sunday)} at 11:59 PM</strong> and it can
              run <strong className="text-gold">{formatSunday(next.sunday)}</strong> at the 10 AM service.
            </>
          ) : (
            <>Send it by Wednesday at 11:59 PM and it can run that Sunday at the 10 AM service.</>
          )}
        </p>
        <a
          href="#form"
          className="mt-8 inline-flex items-center gap-2 rounded-lg bg-gold px-6 py-3 text-sm font-bold text-navy transition-colors hover:bg-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Start the form <span aria-hidden="true">&darr;</span>
        </a>
      </div>
    </section>
  );
}
