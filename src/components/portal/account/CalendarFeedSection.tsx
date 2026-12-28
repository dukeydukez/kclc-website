"use client";

import { useState, useTransition, type ComponentProps } from "react";
import { rotateCalendarFeedToken, setFeedBirthdays, setFeedMinistries } from "@/lib/portal/account/actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { FormMessage } from "../auth/fields";
import { buttonClass } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
// The portal's navy primary: gold fills are for navy surfaces only.
const PRIMARY = buttonClass("primary");
const SECONDARY = `rounded border border-navy bg-white px-4 py-2.5 font-semibold text-navy hover:bg-offwhite disabled:opacity-60 ${FOCUS}`;

type Ministry = { id: string; name: string };
type Props = {
  hasFeed: boolean;
  ministries: Ministry[];
  selected: string[];
  /** The saved "Include birthdays" choice. Off by default. */
  includeBirthdays?: boolean;
  preview?: boolean;
};

const GENERIC = "Something went wrong. Please try again.";
const BIRTHDAYS_LABEL_ID = "feed-birthdays-label";
const BIRTHDAYS_HELP_ID = "feed-birthdays-help";

/** Private calendar link: create, replace and filter by ministry. The link is shown once and never stored here. */
function CalendarFeedSectionBody({ hasFeed, ministries, selected, includeBirthdays = false, preview = false }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [birthdays, setBirthdays] = useState(includeBirthdays);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const feedExists = hasFeed || url !== null;

  function issueLink() {
    if (feedExists && !window.confirm("Get a new link? Your current link will stop working right away.")) return;
    if (preview) return;
    startTransition(async () => {
      const outcome = await rotateCalendarFeedToken();
      setCopied(false);
      if (outcome.ok) {
        setUrl(outcome.url);
        setResult(null);
      } else {
        setResult({ ok: false, error: outcome.error });
      }
    });
  }

  function saveFilter(formData: FormData) {
    if (preview) return;
    const ids = formData.getAll("ministry").filter((v): v is string => typeof v === "string");
    startTransition(async () => setResult(await setFeedMinistries(ids)));
  }

  function toggleBirthdays() {
    const next = !birthdays;
    setBirthdays(next);
    setResult(null);
    if (preview) return;
    startTransition(async () => {
      let outcome: ActionResult;
      try {
        outcome = await setFeedBirthdays(next);
      } catch {
        outcome = { ok: false, error: GENERIC };
      }
      if (!outcome.ok) {
        setBirthdays(!next);
        setResult(outcome);
      }
    });
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div>
      <p className="mb-4 text-sm text-darktext">
        Add portal events to Google Calendar, Outlook or Apple Calendar with a private link. Anyone with the link can see
        the events, so keep it to yourself.
      </p>
      <FormMessage result={result} />
      {url ? (
        <div className="mb-4 rounded border border-gold bg-gold/10 p-3">
          <label htmlFor="feed-url" className="mb-1 block text-sm font-semibold text-navy">
            Your calendar link
          </label>
          <input id="feed-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className={`mb-2 w-full rounded border border-line bg-white px-3 py-2 font-mono text-xs text-darktext ${FOCUS}`} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => copyLink(url)} className={SECONDARY}>
              {copied ? "Copied" : "Copy link"}
            </button>
            <p className="text-xs text-subtext">Copy it now. We only show it once.</p>
          </div>
        </div>
      ) : null}
      <div className="mb-6">
        <button type="button" onClick={issueLink} disabled={pending} className={feedExists ? SECONDARY : PRIMARY}>
          {feedExists ? "Get a new link" : "Create my calendar link"}
        </button>
        {feedExists ? <p className="mt-2 text-xs text-subtext">A new link replaces the old one. The old link stops working.</p> : null}
      </div>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <p id={BIRTHDAYS_LABEL_ID} className="font-semibold text-navy">
            Include birthdays
          </p>
          <p id={BIRTHDAYS_HELP_ID} className="mt-1 text-sm text-subtext">
            Adds staff birthdays (month and day only) to your phone calendar.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={birthdays}
          aria-labelledby={BIRTHDAYS_LABEL_ID}
          aria-describedby={BIRTHDAYS_HELP_ID}
          disabled={pending || !feedExists}
          onClick={toggleBirthdays}
          className={`relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-60 ${FOCUS}`}
        >
          <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${birthdays ? "bg-navy" : "bg-line"}`}>
            <span className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-standard motion-reduce:transition-none ${birthdays ? "translate-x-5" : "translate-x-0"}`} />
          </span>
        </button>
      </div>
      {feedExists && ministries.length > 0 ? (
        <form action={saveFilter}>
          <fieldset className="mb-4">
            <legend className="mb-1 text-sm font-semibold text-navy">Ministries in my calendar</legend>
            <p className="mb-2 text-xs text-subtext">Leave them all unticked to include every ministry.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {ministries.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-sm text-darktext">
                  <input type="checkbox" name="ministry" value={m.id} defaultChecked={selected.includes(m.id)} className={`h-4 w-4 accent-navy ${FOCUS}`} />
                  {m.name}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={pending} className={SECONDARY}>
            Save calendar filter
          </button>
        </form>
      ) : null}
    </div>
  );
}

/**
 * Never shown while viewing as someone: calendar_feeds stays on the signed-in admin, so these would be their own link and choices.
 */
export function CalendarFeedSection(props: ComponentProps<typeof CalendarFeedSectionBody>) {
  const { readOnly } = useViewAs();
  return readOnly ? null : <CalendarFeedSectionBody {...props} />;
}
