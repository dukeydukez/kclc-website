"use client";

// The flags, the editable draft and its live preview. From lg up the fields and
// the preview sit side by side. Below lg the fields wait behind "Edit the text",
// and that button is all that sits above the preview, so the preview is the
// first thing read and the fields open where the button is. The preview uses
// the forum's own renderer, so it shows the post exactly as the thread page
// will. A flag that quotes the post can point at it ("Show me"). The actions
// stay in reach: a bar above the tab bar on phones, sticky in the form column
// from lg up. Skipping asks once more, inline.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { BODY_MAX, TITLE_MAX } from "@/lib/portal/forum/schema";
import { FORUM_MARKDOWN, renderPostMarkdown } from "@/lib/portal/updates/markdown";
import { publishWordDraft, skipWordDraft } from "@/lib/portal/word-drafts/actions";
import type { WordDraftView } from "@/lib/portal/word-drafts/load";
import { findQuote, quoteInHtml } from "@/lib/portal/word-drafts/quote";
import type { DraftFlag } from "@/lib/portal/word-drafts/schema";
import { Control } from "../calendar/FormControls";
import { FORMAT_HINT, FormattingHelp } from "../FormattingHelp";
import { Alert, Button } from "../ui";
import { PostBody } from "./PostBody";

const TITLE_ID = "word-draft-title";
const BODY_ID = "word-draft-body";
const FIELD_IDS: Record<string, string> = { title: TITLE_ID, body: BODY_ID };

const BODY_ROOT_ID = "word-draft-preview-body";
const EDIT_ID = "word-draft-edit";
// A quote can cross several text nodes (bold, italics), so it becomes several marks side by side.
// Each carries the top and bottom border; only the ends close the box, so it reads as one highlight.
const MARK = "border-y-2 border-navy bg-gold/30 text-darktext focus:outline-none";
const MARK_START = "rounded-l-sm border-l-2 pl-0.5";
const MARK_END = "rounded-r-sm border-r-2 pr-0.5";

/** The preview's HTML, with links kept out of the Tab order: it isn't the post yet, but a click still opens them. */
function previewHtml(body: string): string {
  return renderPostMarkdown(body, FORUM_MARKDOWN).replace(/<a /g, '<a tabindex="-1" ');
}

/** Wraps the first match of `quote` under `root` in marks and returns the first one, clearing earlier marks. */
function highlight(root: HTMLElement, quote: string): HTMLElement | null {
  root.querySelectorAll("mark[data-flag-mark]").forEach((m) => m.replaceWith(...m.childNodes));
  root.normalize();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; start: number }[] = [];
  let text = "";
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  const hit = findQuote(text, quote);
  if (!hit) return null;
  const marks: HTMLElement[] = [];
  for (const { node, start } of nodes) {
    const from = Math.max(hit[0], start) - start;
    const to = Math.min(hit[1], start + node.data.length) - start;
    if (from >= to || !node.data.slice(from, to).trim()) continue;
    if (to < node.data.length) node.splitText(to);
    const part = from > 0 ? node.splitText(from) : node;
    const mark = document.createElement("mark");
    mark.dataset.flagMark = "";
    mark.className = MARK;
    part.replaceWith(mark);
    mark.append(part);
    marks.push(mark);
  }
  marks[0]?.classList.add(...MARK_START.split(" "));
  marks.at(-1)?.classList.add(...MARK_END.split(" "));
  return marks[0] ?? null;
}

function Preview({ title, html }: { title: string; html: string }) {
  // Same renderer, options and body component as the thread page, so the preview can't drift from it.
  return (
    <section aria-labelledby="word-draft-preview" className="min-w-0 rounded-lg bg-white p-5 shadow-sm ring-1 ring-line sm:p-6">
      <h2 id="word-draft-preview" className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">
        Preview: not posted yet
      </h2>
      <p className="mt-2 font-[family-name:var(--font-display)] text-2xl text-balance text-navy [overflow-wrap:anywhere]">{title}</p>
      <div id={BODY_ROOT_ID}>
        <PostBody html={html} />
      </div>
    </section>
  );
}

function Flags({ flags, html }: { flags: DraftFlag[]; html: string }) {
  // Decided from the HTML itself, on the server and in the browser alike, so the button never shifts the layout.
  const found = useMemo(() => flags.map((f) => f.quote !== null && quoteInHtml(html, f.quote)), [flags, html]);
  if (flags.length === 0) return null;
  function show(quote: string) {
    const root = document.getElementById(BODY_ROOT_ID);
    const first = root ? highlight(root, quote) : null;
    if (!first) return;
    first.tabIndex = -1;
    // Focus first: a focus call during the smooth scroll would cut it short, leaving the quote under the action bar.
    first.focus({ preventScroll: true });
    first.scrollIntoView({ block: "center" });
  }
  return (
    <section aria-labelledby="word-draft-flags" className="max-w-[70ch] rounded-lg border border-navy bg-gold/10 px-5 py-4">
      <h2 id="word-draft-flags" className="font-[family-name:var(--font-display)] text-xl text-navy">
        Check before posting
      </h2>
      <ul className="mt-2 list-disc space-y-2 pl-6 text-pretty text-darktext [overflow-wrap:anywhere]">
        {flags.map((flag, i) => (
          <li key={i}>
            {/* The last two words share a line, so no word sits alone above "Show me". */}
            {flag.text.replace(/ (\S+)$/, "\u00a0$1")}
            {flag.quote !== null && found[i] ? (
              <>
                {" "}
                {/* Negative margins keep the 44px target from stretching the line it sits on. */}
                <Button variant="quiet" className="-my-3 underline" aria-label={`Show me: ${flag.quote}`} onClick={() => show(flag.quote as string)}>
                  Show me
                </Button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

const SKIP_ID = "word-draft-skip";
const SKIP_NO_ID = "word-draft-skip-no";

function SkipConfirm({ pending, onYes, onNo }: { pending: boolean; onYes: () => void; onNo: () => void }) {
  // Focus lands on the safe answer.
  useEffect(() => document.getElementById(SKIP_NO_ID)?.focus(), []);
  return (
    <div role="group" aria-labelledby="word-draft-skip-q" className="flex flex-wrap items-center gap-3">
      <p id="word-draft-skip-q" className="w-full text-pretty font-semibold text-navy">
        Skip this week? Nothing goes to the forum, and this draft can’t be posted later.
      </p>
      <Button variant="secondary" disabled={pending} onClick={onYes}>
        {pending ? "Skipping…" : "Yes, skip this week"}
      </Button>
      <Button id={SKIP_NO_ID} variant="secondary" disabled={pending} onClick={onNo}>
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
  // Set by "Keep the draft", so focus goes back to the button that opened the question.
  const [backOut, setBackOut] = useState(false);
  // Below lg the fields start closed behind "Edit the text"; from lg up they always show.
  const [open, setOpen] = useState(false);
  const html = useMemo(() => previewHtml(body), [body]);
  const alertRef = useRef<HTMLDivElement>(null);

  // After a refusal, focus goes to the first field in error, or else to the message.
  useEffect(() => {
    if (!error) return;
    const first = Object.keys(errors)[0];
    (first ? document.getElementById(FIELD_IDS[first] ?? TITLE_ID) : alertRef.current)?.focus();
  }, [error, errors]);

  useEffect(() => {
    if (backOut && !confirming) document.getElementById(SKIP_ID)?.focus();
  }, [backOut, confirming]);

  function fail(message: string, fieldErrors: Record<string, string> = {}) {
    if (Object.keys(fieldErrors).length > 0) setOpen(true);
    setErrors(fieldErrors);
    setError(message);
  }

  function post() {
    startTransition(async () => {
      setError(null);
      setErrors({});
      const out = await publishWordDraft(draft.id, { title, body });
      // Success redirects on the server to the new thread and never resolves here;
      // the ok branch exists only because the action shares ForumResult.
      if (!out.ok) fail(out.error, out.fieldErrors);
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
      <Flags flags={draft.flags} html={html} />
      {error ? (
        <div ref={alertRef} tabIndex={-1} className="focus-visible:outline-none">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Button variant="secondary" aria-expanded={open} aria-controls={EDIT_ID} onClick={() => setOpen(!open)} className="lg:hidden">
            Edit the text
          </Button>
          <div id={EDIT_ID} className={`${open ? "mt-4" : "hidden"} min-w-0 space-y-6 rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7 lg:mt-0 lg:block`}>
            <Control id={TITLE_ID} label="Title" error={errors.title}>
              {(p) => (
                <textarea
                  {...p}
                  value={title}
                  rows={2}
                  // One line of text that wraps: a pasted line break becomes a space, and Enter adds nothing.
                  onChange={(e) => setTitle(e.target.value.replace(/[\r\n]+/g, " "))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  maxLength={TITLE_MAX}
                  autoComplete="off"
                  className={`${p.className} resize-none`}
                />
              )}
            </Control>
            <Control id={BODY_ID} label="Message" hint={FORMAT_HINT} error={errors.body}>
              {(p) => (
                <textarea {...p} value={body} onChange={(e) => setBody(e.target.value)} maxLength={BODY_MAX} rows={14} className={`${p.className} min-h-64`} />
              )}
            </Control>
            <FormattingHelp autolinks />
          </div>
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Preview title={title} html={html} />
        </div>
        <div
          data-word-actions
          className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-20 -mx-4 space-y-2 border-t border-silver bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:top-6 lg:bottom-auto lg:col-start-1 lg:row-start-2 lg:mx-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0"
        >
          {confirming ? (
            <SkipConfirm
              pending={pending}
              onYes={skip}
              onNo={() => {
                setBackOut(true);
                setConfirming(false);
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={pending} onClick={post}>
                {pending ? "Posting…" : "Post to the forum"}
              </Button>
              <Button
                id={SKIP_ID}
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  // A fresh question: only a later "Keep the draft" should bring focus back here.
                  setBackOut(false);
                  setConfirming(true);
                }}
              >
                Skip this week
              </Button>
            </div>
          )}
          <p className="text-sm text-pretty text-subtext">Posting puts this in General under your name.</p>
        </div>
      </div>
    </div>
  );
}
