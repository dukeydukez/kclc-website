"use client";

// The Word This Week review page: the service, the flags to check, then the
// editable draft beside its live preview. A posted or skipped draft is final,
// so it shows its state and nothing to press.
import Link from "next/link";
import { useState } from "react";
import type { WordDraftStatus, WordDraftView } from "@/lib/portal/word-drafts/load";
import { Badge, pageClass } from "../ui";
import { MetaLine } from "./MetaLine";
import { WordDraftForm } from "./WordDraftForm";

const FORUM = "/portal/forum";
const LINK =
  "inline-flex min-h-11 items-center gap-1 rounded font-semibold text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const BACK =
  "inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function Header({ draft, decided }: { draft: WordDraftView; decided: boolean }) {
  // The video link is a 44px touch target; the other parts take the same height and
  // centre their text, so every part on a shared line sits on one baseline.
  const row = draft.videoUrl ? "inline-flex min-h-11 items-center" : "";
  return (
    <header className="mb-6 mt-3">
      <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">The Word This Week</p>
      <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-balance text-navy sm:text-4xl">
        {decided ? "This week’s post" : "Review this week’s post"}
      </h1>
      <MetaLine
        className="mt-2 text-pretty text-subtext"
        parts={[
          { key: "date", content: draft.serviceDate, className: `${row} font-semibold text-navy` },
          ...(draft.preacher ? [{ key: "preacher", content: draft.preacher, className: row }] : []),
          ...(draft.videoUrl
            ? [
                {
                  key: "video",
                  content: (
                    <a href={draft.videoUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
                      Watch the service<span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ),
                },
              ]
            : []),
        ]}
      />
    </header>
  );
}

function Flags({ flags }: { flags: string[] }) {
  if (flags.length === 0) return null;
  return (
    <section aria-labelledby="word-draft-flags" className="mb-6 rounded-lg border border-navy bg-gold/10 px-5 py-4">
      <h2 id="word-draft-flags" className="font-[family-name:var(--font-display)] text-xl text-navy">
        Check before posting
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-6 text-pretty text-darktext [overflow-wrap:anywhere]">
        {flags.map((flag, i) => (
          <li key={i}>{flag}</li>
        ))}
      </ul>
    </section>
  );
}

function Decided({ status, threadId }: { status: Exclude<WordDraftStatus, "draft">; threadId: string | null }) {
  return (
    <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
      {status === "posted" ? (
        <>
          <Badge tone="navy">Already posted</Badge>
          {threadId ? (
            <p className="mt-3">
              <Link href={`${FORUM}/${threadId}`} className={LINK}>
                Open the thread
              </Link>
            </p>
          ) : (
            <p className="mt-3 text-pretty text-subtext">The forum thread has since been deleted.</p>
          )}
        </>
      ) : (
        <>
          <Badge tone="neutral">Skipped</Badge>
          <p className="mt-3 text-pretty text-subtext">Nothing goes to the forum for this week.</p>
        </>
      )}
    </div>
  );
}

export function WordDraftReview({ draft }: { draft: WordDraftView }) {
  // Set after a skip, so the page settles before the refresh lands.
  const [skipped, setSkipped] = useState(false);
  const status: WordDraftStatus = skipped ? "skipped" : draft.status;
  return (
    <div className={pageClass()}>
      <Link href={FORUM} className={BACK}>
        <span aria-hidden="true">←</span> All threads
      </Link>
      <Header draft={draft} decided={status !== "draft"} />
      {status === "draft" ? (
        <>
          <Flags flags={draft.flags} />
          <WordDraftForm draft={draft} onSkipped={() => setSkipped(true)} />
        </>
      ) : (
        <Decided status={status} threadId={draft.threadId} />
      )}
    </div>
  );
}
