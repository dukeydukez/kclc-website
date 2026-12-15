"use client";

// The editable draft and its live preview, side by side from lg up and stacked
// below that. The preview uses the forum's own renderer, so it shows the post
// exactly as the thread page will. Skipping asks once more, inline.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { BODY_MAX, TITLE_MAX } from "@/lib/portal/forum/schema";
import { renderPostMarkdown } from "@/lib/portal/updates/markdown";
import { publishWordDraft, skipWordDraft } from "@/lib/portal/word-drafts/actions";
import type { WordDraftView } from "@/lib/portal/word-drafts/load";
import { Control } from "../calendar/FormControls";
import { FORMAT_HINT, FormattingHelp } from "../FormattingHelp";
import { Alert, Button } from "../ui";

const TITLE_ID = "word-draft-title";
const BODY_ID = "word-draft-body";
const FIELD_IDS: Record<string, string> = { title: TITLE_ID, body: BODY_ID };

/** Same look as a thread's opening post (ThreadView's Body). */
const PREVIEW_BODY =
  "mt-3 max-w-[60ch] space-y-3 text-pretty text-darktext [overflow-wrap:anywhere] [&_a]:font-semibold [&_a]:text-burgundy [&_a]:rounded [&_a]:underline [&_a]:underline-offset-4 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-navy [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6";

function Preview({ title, body }: { title: string; body: string }) {
  // renderPostMarkdown escapes everything and only emits safe links, as on the thread page.
  const html = useMemo(() => renderPostMarkdown(body, { autolink: true }), [body]);
  return (
    <section aria-labelledby="word-draft-preview" className="min-w-0 rounded-lg bg-offwhite/70 p-5 ring-1 ring-silver sm:p-6">
      <h2 id="word-draft-preview" className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">
        Preview
      </h2>
      <p className="mt-2 font-[family-name:var(--font-display)] text-2xl text-balance text-navy [overflow-wrap:anywhere]">{title}</p>
      <div className={PREVIEW_BODY} dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}

const SKIP_YES_ID = "word-draft-skip-yes";

function SkipConfirm({ pending, onYes, onNo }: { pending: boolean; onYes: () => void; onNo: () => void }) {
  useEffect(() => document.getElementById(SKIP_YES_ID)?.focus(), []);
  return (
    <div role="group" aria-labelledby="word-draft-skip-q" className="flex flex-wrap items-center gap-3">
      <p id="word-draft-skip-q" className="w-full text-pretty font-semibold text-navy">
        Skip this week? Nothing goes to the forum, and this draft can’t be posted later.
      </p>
      <Button id={SKIP_YES_ID} variant="secondary" disabled={pending} onClick={onYes}>
        {pending ? "Skipping…" : "Yes, skip this week"}
      </Button>
      <Button variant="quiet" disabled={pending} onClick={onNo}>
        Keep the draft
      </Button>
    </div>
  );
}

export function WordDraftForm({ draft, onSkipped }: { draft: WordDraftView; onSkipped: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);

  // After a refusal, focus goes to the first field in error, or else to the message.
  useEffect(() => {
    if (!error) return;
    const first = Object.keys(errors)[0];
    (first ? document.getElementById(FIELD_IDS[first] ?? TITLE_ID) : alertRef.current)?.focus();
  }, [error, errors]);

  function fail(message: string, fieldErrors: Record<string, string> = {}) {
    setErrors(fieldErrors);
    setError(message);
  }

  function post() {
    startTransition(async () => {
      setError(null);
      setErrors({});
      const out = await publishWordDraft(draft.id, { title, body });
      // On success the server redirects to the new thread; this is only a fallback.
      if (out.ok) router.push(`/portal/forum/${out.id}`);
      else fail(out.error, out.fieldErrors);
    });
  }

  function skip() {
    startTransition(async () => {
      setError(null);
      const out = await skipWordDraft(draft.id);
      setConfirming(false);
      if (!out.ok) return fail(out.error ?? "Something went wrong. Please try again.");
      onSkipped();
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div ref={alertRef} tabIndex={-1} className="focus-visible:outline-none">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6 rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
          <Control id={TITLE_ID} label="Title" error={errors.title}>
            {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TITLE_MAX} autoComplete="off" />}
          </Control>
          <Control id={BODY_ID} label="Message" hint={FORMAT_HINT} error={errors.body}>
            {(p) => (
              <textarea {...p} value={body} onChange={(e) => setBody(e.target.value)} maxLength={BODY_MAX} rows={14} className={`${p.className} min-h-64`} />
            )}
          </Control>
          <FormattingHelp autolinks />
        </div>
        <Preview title={title} body={body} />
      </div>
      {confirming ? (
        <SkipConfirm pending={pending} onYes={skip} onNo={() => setConfirming(false)} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={pending} onClick={post}>
            {pending ? "Posting…" : "Post to the forum"}
          </Button>
          <Button variant="secondary" disabled={pending} onClick={() => setConfirming(true)}>
            Skip this week
          </Button>
        </div>
      )}
      <p className="text-sm text-pretty text-subtext">Posting puts this in General under your name.</p>
    </div>
  );
}
