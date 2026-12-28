"use client";

// The reaction row under a thread's opening post or a reply: five fixed
// reactions, each a toggle with its count. Hands draw in the viewer's chosen
// skin tone, kept in localStorage and shared by every bar on the page.
import { useId, useOptimistic, useState, useSyncExternalStore, useTransition } from "react";
import { setReaction } from "@/lib/portal/forum/actions";
import { HAND_TONES, type ReactionSummary, SKIN_TONES, type SkinTone, withTone } from "@/lib/portal/forum/reactions";
import { useViewAs } from "../view-as/ViewAsContext";

export const HAND_TONE_KEY = "kclc.portal.handTone";
const TONE_EVENT = "kclc:hand-tone";
const THUMBS = "\u{1F44D}";

const RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const CHIP = `inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm ring-1 ring-inset disabled:opacity-60 ${RING}`;

function readTone(): SkinTone | null {
  try {
    const stored = window.localStorage.getItem(HAND_TONE_KEY);
    return SKIN_TONES.find((t) => t === stored) ?? null;
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(TONE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(TONE_EVENT, onChange);
  };
}

function saveTone(tone: SkinTone | null): void {
  try {
    if (tone) window.localStorage.setItem(HAND_TONE_KEY, tone);
    else window.localStorage.removeItem(HAND_TONE_KEY);
  } catch {
    // Private mode or storage full: the choice lasts until the page reloads.
  }
  window.dispatchEvent(new Event(TONE_EVENT));
}

/** The viewer's hand colour. Default yellow on the server and until chosen. */
function useHandTone(): SkinTone | null {
  return useSyncExternalStore(subscribe, readTone, () => null);
}

function HandTonePicker({ tone }: { tone: SkinTone | null }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        aria-label={`Hand colour: ${HAND_TONES.find((t) => t.tone === tone)?.name ?? "Default"}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-subtext hover:bg-offwhite ${RING}`}
      >
        <span aria-hidden="true" className="text-base opacity-70">
          {withTone(THUMBS, tone)}
        </span>
      </button>
      {open ? (
        <div id={id} role="radiogroup" aria-label="Hand colour" className="flex flex-wrap items-center">
          {HAND_TONES.map((t) => (
            <label key={t.name} className="relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
              <input
                type="radio"
                name={`${id}-tone`}
                aria-label={t.name}
                checked={t.tone === tone}
                onChange={() => saveTone(t.tone)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-lg peer-checked:bg-gold/20 peer-checked:ring-2 peer-checked:ring-navy peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-navy"
              >
                {withTone(THUMBS, t.tone)}
              </span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

type Props = {
  threadId: string;
  /** Set for a reply; the opening post leaves it out. */
  replyId?: string;
  summary: ReactionSummary[];
  /** Names the group, e.g. "Reactions to Keisha’s reply". */
  label: string;
  /** Dev preview: buttons do nothing. */
  inert?: boolean;
};

export function ReactionBar({ threadId, replyId, summary, label, inert = false }: Props) {
  // The counts stay readable while viewing; the toggles go dim (the banner says read-only).
  const { readOnly } = useViewAs();
  const tone = useHandTone();
  const [shown, flip] = useOptimistic(summary, (current: ReactionSummary[], emoji: string) =>
    current.map((s) => (s.emoji === emoji ? { ...s, mine: !s.mine, count: Math.max(0, s.count + (s.mine ? -1 : 1)) } : s)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle(s: ReactionSummary) {
    if (inert || readOnly) return;
    setError(null);
    const input = { threadId, replyId, emoji: s.emoji, skinTone: s.hand ? tone : null, on: !s.mine };
    startTransition(async () => {
      flip(s.emoji);
      try {
        const out = await setReaction(input);
        if (!out.ok) setError(out.error);
      } catch {
        setError("We couldn’t save your reaction. Please try again.");
      }
    });
  }

  return (
    <div className="mt-4">
      <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
        {shown.map((s) => (
          <button
            key={s.emoji}
            type="button"
            aria-pressed={s.mine}
            aria-label={`React with ${s.name} (${s.count})`}
            disabled={readOnly}
            onClick={() => toggle(s)}
            className={`${CHIP} ${s.mine ? "bg-gold/20 font-semibold text-navy ring-navy" : "bg-white text-subtext ring-silver hover:bg-offwhite"}`}
          >
            <span aria-hidden="true" className="text-base leading-none">
              {withTone(s.emoji, tone)}
            </span>
            {s.count > 0 ? <span aria-hidden="true">{s.count}</span> : null}
          </button>
        ))}
        <HandTonePicker tone={tone} />
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </div>
  );
}
