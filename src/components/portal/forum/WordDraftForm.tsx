"use client";

// The flags, the editable draft and its live preview. From lg up the fields and
// the preview sit side by side. Below lg the fields wait behind "Edit the text",
// and that button is all that sits above the preview, so the preview is the
// first thing read and the fields open where the button is. The preview uses
// the forum's own renderer, so it shows the post exactly as the thread page
// will. A flag that quotes the post can point at it ("Show me"), and the quote
// offers a way back to the checks. The actions stay in reach: a bar above the
// tab bar on phones; from lg the fields and the actions travel together beside
// the preview. Skipping asks once more, inline.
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
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

const TITLE_ID = "word-draft-title";
const BODY_ID = "word-draft-body";
const FIELD_IDS: Record<string, string> = { title: TITLE_ID, body: BODY_ID };

const BODY_ROOT_ID = "word-draft-preview-body";
const EDIT_ID = "word-draft-edit";
const BAR_CLEARANCE = 16;
const FLAGS_ID = "word-draft-flags-box";
const showId = (i: number) => `word-draft-show-${i}`;
// The quote is one box, whatever bold or italics it crosses, and the box takes focus.
const QUOTE_MARK = "rounded-sm border-2 border-navy bg-gold/30 px-0.5 text-darktext [box-decoration-break:clone]";
const BACK_LINK =
  "ml-2 rounded-sm text-sm font-semibold text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const BLOCK = "p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th";

/** The preview's HTML, with links kept out of the Tab order: it isn't the post yet, but a click still opens them. */
function previewHtml(body: string): string {
  return renderPostMarkdown(body, FORUM_MARKDOWN).replace(/<a /g, '<a tabindex="-1" ');
}

/** Undoes an earlier highlight, leaving the text as the renderer drew it. */
function clearHighlight(root: HTMLElement) {
  root.querySelectorAll("[data-flag-back]").forEach((b) => b.remove());
  root.querySelectorAll<HTMLElement>("[data-flag-quote]").forEach((box) => {
    const mark = box.firstElementChild;
    box.replaceWith(...(mark ? mark.childNodes : box.childNodes));
  });
  root.normalize();
}

/** Climbs out of inline elements the quote fully covers, so wrapping never splits a bold or an italic. */
function edge(root: HTMLElement, node: Node, first: boolean): Node {
  let n = node;
  while (n.parentNode && n.parentNode !== root && !(n.parentNode as Element).matches(BLOCK) && (first ? n.parentNode.firstChild : n.parentNode.lastChild) === n) {
    n = n.parentNode;
  }
  return n;
}

/**
 * Wraps the first match of `quote` under `root` in one focusable box with a
 * "Back to the checks" button after it, and returns the box. A quote that runs
 * across two paragraphs is boxed up to the end of the first.
 */
function highlight(root: HTMLElement, quote: string, onBack: () => void): HTMLElement | null {
  clearHighlight(root);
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
  const from = nodes.find(({ node, start }) => hit[0] >= start && hit[0] < start + node.data.length);
  const to = nodes.find(({ node, start }) => hit[1] > start && hit[1] <= start + node.data.length);
  if (!from || !to) return null;
  const range = document.createRange();
  const startOffset = hit[0] - from.start;
  const endOffset = hit[1] - to.start;
  if (startOffset === 0) range.setStartBefore(edge(root, from.node, true));
  else range.setStart(from.node, startOffset);
  if (endOffset === to.node.data.length) range.setEndAfter(edge(root, to.node, false));
  else range.setEnd(to.node, endOffset);
  const block = from.node.parentElement?.closest(BLOCK) ?? null;
  if (block && block !== (to.node.parentElement?.closest(BLOCK) ?? null)) range.setEnd(block, block.childNodes.length);

  const box = document.createElement("span");
  box.dataset.flagQuote = "";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", `Flagged quote: ${quote}`);
  box.tabIndex = -1;
  box.className = "focus:outline-none";
  const mark = document.createElement("mark");
  mark.className = QUOTE_MARK;
  mark.append(range.extractContents());
  box.append(mark);
  range.insertNode(box);
  // Extraction can leave an empty shell of a bold or italic it only partly covered.
  root.querySelectorAll("strong:empty, em:empty").forEach((e) => e.remove());

  const back = document.createElement("button");
  back.type = "button";
  back.dataset.flagBack = "";
  back.className = BACK_LINK;
  back.textContent = "Back to the checks";
  back.addEventListener("click", onBack);
  box.after(back);
  return box;
}

/** Focus first, then scroll: a focus call during the smooth scroll would cut it short. */
function bringTo(el: HTMLElement | null, block: ScrollLogicalPosition) {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block });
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
  function show(i: number, quote: string) {
    const root = document.getElementById(BODY_ROOT_ID);
    // Back goes to the next flag that can show its quote, or to the box after the last.
    const next = found.findIndex((ok, j) => ok && j > i);
    const back = () => bringTo(document.getElementById(next >= 0 ? showId(next) : FLAGS_ID), "center");
    bringTo(root ? highlight(root, quote, back) : null, "center");
  }
  return (
    <section
      id={FLAGS_ID}
      tabIndex={-1}
      aria-labelledby="word-draft-flags"
      className="max-w-[70ch] rounded-lg border border-navy bg-gold/10 px-5 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
    >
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
                {/* Negative margins keep the 44px target from stretching the line it sits on, so the
                    focus ring goes on the label alone, where it can’t cross the line above. */}
                <Button
                  id={showId(i)}
                  variant="quiet"
                  className="group -my-3 underline focus-visible:outline-none!"
                  aria-label={`Show me: ${flag.quote}`}
                  onClick={() => show(i, flag.quote as string)}
                >
                  <span data-show-label className="rounded-sm group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-navy">
                    Show me
                  </span>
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
  const { readOnly, firstName } = useViewAs();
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
  // Set when the reader opens the fields, so they're brought into view (and, from the keyboard, focused).
  const [reveal, setReveal] = useState<{ keyboard: boolean } | null>(null);
  const html = useMemo(() => previewHtml(body), [body]);
  const alertRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  // After a refusal, focus goes to the first field in error, or else to the message.
  useEffect(() => {
    if (!error) return;
    const first = Object.keys(errors)[0];
    (first ? document.getElementById(FIELD_IDS[first] ?? TITLE_ID) : alertRef.current)?.focus();
  }, [error, errors]);

  // From lg the actions stick under the fields, so they need the fields' height as their offset, and
  // the fields keep the actions' height free below them so the two can't overlap at the end of the page.
  useEffect(() => {
    const fields = fieldsRef.current;
    const actions = actionsRef.current;
    if (!fields || !actions || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      gridRef.current?.style.setProperty("--word-fields-h", `${fields.offsetHeight}px`);
      gridRef.current?.style.setProperty("--word-actions-h", `${actions.offsetHeight}px`);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(fields);
    observer.observe(actions);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!reveal) return;
    const panel = document.getElementById(EDIT_ID);
    if (reveal.keyboard) document.getElementById(TITLE_ID)?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "start" });
  }, [reveal]);

  // Below lg the actions bar is sticky over the form, and the shell only clears its own tab bar,
  // so a field Tab lands on under the bar is lifted 16px clear of it, never under the sticky header.
  // Instant, so the shell's own nudge, which runs next, measures the field already clear.
  function clearActions(e: React.FocusEvent) {
    if (!window.matchMedia?.("(width < 64rem)").matches) return;
    const bar = document.querySelector("[data-word-actions]")?.getBoundingClientRect();
    if (!bar) return;
    const box = (e.target as HTMLElement).getBoundingClientRect();
    const need = box.bottom - (bar.top - BAR_CLEARANCE);
    const room = box.top - (document.querySelector("[data-portal-header]")?.getBoundingClientRect().bottom ?? 0) - BAR_CLEARANCE;
    const by = Math.min(need, room);
    if (need > 0 && by > 0) window.scrollBy({ top: by, behavior: "instant" });
  }

  function toggle(keyboard: boolean) {
    setOpen(!open);
    setReveal(open ? null : { keyboard });
  }

  useEffect(() => {
    if (backOut && !confirming) document.getElementById(SKIP_ID)?.focus();
  }, [backOut, confirming]);

  function fail(message: string, fieldErrors: Record<string, string> = {}) {
    if (Object.keys(fieldErrors).length > 0) setOpen(true);
    setErrors(fieldErrors);
    setError(message);
  }

  function post() {
    if (readOnly) return;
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
    if (readOnly) return;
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
      <ReadOnlyNote firstName={firstName} className="" />
      <Flags flags={draft.flags} html={html} />
      {error ? (
        <div ref={alertRef} tabIndex={-1} className="focus-visible:outline-none">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      {/* DOM order is the phone order: fields, Preview, actions. From lg the Preview spans the right
          column, the fields stick at the top of the left one, and the actions stick right under them
          (their offset is the fields’ measured height). */}
      <div ref={gridRef} className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-y-0">
        <div data-word-fields ref={fieldsRef} className="min-w-0 lg:sticky lg:top-6 lg:col-start-1 lg:row-start-1 lg:mb-[calc(1.5rem+var(--word-actions-h,0px))]">
          <Button variant="secondary" aria-expanded={open} aria-controls={EDIT_ID} onClick={(e) => toggle(e.detail === 0)} className="lg:hidden">
            <span aria-hidden="true" className={`inline-block text-burgundy transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
              ▸
            </span>
            {open ? "Hide the text" : "Edit the text"}
          </Button>
          <div
            id={EDIT_ID}
            onFocus={clearActions}
            className={`${open ? "mt-4" : "hidden"} min-w-0 scroll-mt-20 space-y-6 rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7 lg:mt-0 lg:block`}
          >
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
                  // Two rows at least, growing with a long title where the browser can.
                  className={`${p.className} min-h-[calc(2lh+1rem+2px)] resize-none [field-sizing:content]`}
                />
              )}
            </Control>
            <Control id={BODY_ID} label="Message" hint={FORMAT_HINT} error={errors.body}>
              {(p) => (
                <textarea
                  {...p}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  maxLength={BODY_MAX}
                  rows={14}
                  // From lg the fields and the actions stick together, so they have to fit the window.
                  className={`${p.className} min-h-64 lg:max-h-[calc(100dvh-26rem)]`}
                />
              )}
            </Control>
            <FormattingHelp autolinks />
          </div>
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <Preview title={title} html={html} />
        </div>
        <div
          data-word-actions
          ref={actionsRef}
          className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-20 -mx-4 space-y-2 border-t border-silver bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:sticky lg:bottom-auto lg:top-[calc(3rem+var(--word-fields-h,0px))] lg:col-start-1 lg:row-start-2 lg:-mt-[var(--word-actions-h,0px)] lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0"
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
              <Button disabled={pending || readOnly} onClick={post}>
                {pending ? "Posting…" : "Post to the forum"}
              </Button>
              <Button
                id={SKIP_ID}
                variant="secondary"
                disabled={pending || readOnly}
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
          {/* While the skip question is open, posting isn't on the table. */}
          {confirming ? null : <p className="text-sm text-pretty text-subtext">Posting puts this in General under your name.</p>}
        </div>
      </div>
    </div>
  );
}
