"use client";

// The only screen that opens a sensitive folder: the person's own two-step code,
// checked on the server by unlockSensitiveFolder. A sign-in code, a cookie or a
// client value never unlocks anything; success just refreshes so the server
// renders the folder. The frame matches AuthCard (navy band, gold rule) inside
// the portal shell.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState, useTransition } from "react";
import { safePortalNext } from "@/lib/portal/access";
import { SENSITIVE_COPY, UNLOCK_ATTEMPT_WINDOW_MINUTES, keepWhole } from "@/lib/portal/files/sensitive";
import { type UnlockResult, unlockSensitiveFolder } from "@/lib/portal/files/unlock";
import type { FolderCard } from "@/lib/portal/files/view";
import { ButtonLink, buttonClass, pageClass } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { LockMark } from "./LockMark";

const BACK =
  "inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const INVALID = "Enter the 6-digit code from your authenticator app.";
const GENERIC = "Something went wrong. Please try again.";
/** The pause lasts as long as the server's attempt window; the server still decides. */
const PAUSE_MS = UNLOCK_ATTEMPT_WINDOW_MINUTES * 60_000;

type Failure = Extract<UnlockResult, { ok: false }>;

type Props = {
  basePath: string;
  folder: FolderCard;
  /** False when the person has no verified two-step factor yet. */
  hasFactor: boolean;
  /** Dev preview only: the answer to show (null for none yet). Never calls the server. */
  preview?: UnlockResult | null;
  /** Inside the unlocked banner after it locks: no back link, no page frame. */
  embedded?: boolean;
};

/** The setup link comes back to this folder (always the live path) once two-step is on. */
function setupHref(folderId: string): string {
  return `/portal/security/setup?next=${encodeURIComponent(safePortalNext(`/portal/files/${folderId}`))}`;
}

/** While viewing as someone: an unlock is a write, and the admin's own unlocks don't count. */
export function sensitiveClosedCopy(firstName: string): string {
  return `This folder is sensitive. Its files stay closed while viewing as ${firstName}.`;
}

export function SensitiveUnlock({ basePath, folder, hasFactor, preview, embedded = false }: Props) {
  const { readOnly, firstName } = useViewAs();
  const router = useRouter();
  const isPreview = preview !== undefined;
  const [failure, setFailure] = useState<Failure | null>(preview && !preview.ok ? preview : null);
  const [pending, startTransition] = useTransition();
  const needsSetup = !hasFactor || failure?.reason === "no_factor";
  const paused = failure?.reason === "paused";
  // A too-new factor can't open anything yet: no code field to type into, as with no factor.
  const tooNew = failure?.reason === "factor_too_new";
  const showForm = !readOnly && !needsSetup && !tooNew;

  useEffect(() => {
    if (!paused || isPreview) return;
    const timer = setTimeout(() => setFailure(null), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [paused, isPreview]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPreview) return;
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) {
      setFailure({ ok: false, reason: "invalid", message: INVALID });
      return;
    }
    setFailure(null);
    startTransition(async () => {
      let out: UnlockResult;
      try {
        out = await unlockSensitiveFolder({ folderId: folder.id, code });
      } catch {
        out = { ok: false, reason: "error", message: GENERIC };
      }
      if (out.ok) router.refresh();
      else setFailure(out);
    });
  }

  return (
    <div className={embedded ? "mt-4" : pageClass()}>
      {embedded ? null : (
        <Link href={basePath} className={BACK}>
          <span aria-hidden="true">←</span> All folders
        </Link>
      )}
      <section aria-labelledby="unlock-heading" className="mx-auto mt-4 w-full max-w-md overflow-hidden rounded-lg bg-white shadow-xl">
        <div className="flex justify-center bg-navy py-5">
          <LockMark className="h-10 w-10 text-gold" />
        </div>
        <div className="h-1.5 bg-gold" aria-hidden="true" />
        <div className="px-6 py-8 sm:px-10">
          <div className="mb-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy [overflow-wrap:anywhere]">{folder.owner}</p>
            <h1 id="unlock-heading" className="mt-2 font-[family-name:var(--font-display)] text-2xl text-navy">
              {SENSITIVE_COPY.lockedTitle}
            </h1>
            {showForm ? (
              <p className="mt-2 text-sm text-subtext [overflow-wrap:anywhere]">{SENSITIVE_COPY.lockedBody(keepWhole(folder.name))}</p>
            ) : null}
          </div>
          {!readOnly && failure && failure.reason !== "no_factor" ? (
            <p role="alert" className="mb-4 rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
              {failure.message}
            </p>
          ) : null}
          {readOnly ? (
            <p className="text-center text-sm text-darktext">{sensitiveClosedCopy(firstName ?? "")}</p>
          ) : needsSetup ? (
            <div className="text-center">
              <p className="mb-2 text-sm font-semibold text-navy">{SENSITIVE_COPY.needsTwoStep}</p>
              <p className="mb-4 text-sm text-subtext">{SENSITIVE_COPY.newFactorWait}</p>
              <ButtonLink href={setupHref(folder.id)} variant="primary" className="w-full">
                {SENSITIVE_COPY.setUpTwoStep}
              </ButtonLink>
            </div>
          ) : tooNew ? null : (
            <form onSubmit={onSubmit} noValidate>
              <label htmlFor="unlock-code" className="mb-1 block text-sm font-semibold text-navy">
                6-digit code
              </label>
              <input
                id="unlock-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                disabled={paused}
                aria-invalid={failure ? true : undefined}
                className={`mb-4 min-h-11 w-full rounded border bg-white px-3 py-2 text-center text-lg tracking-[0.4em] text-darktext ${failure && !paused ? "border-burgundy" : "border-line"} disabled:cursor-not-allowed disabled:border-line disabled:bg-silver/50 disabled:text-subtext ${FOCUS}`}
              />
              <button type="submit" disabled={pending || paused} aria-disabled={pending || paused} className={buttonClass("primary", "w-full")}>
                {SENSITIVE_COPY.unlockButton}
              </button>
            </form>
          )}
          {readOnly ? null : (
            <p className="mt-6 border-t border-silver pt-4 text-center text-sm text-subtext">{SENSITIVE_COPY.recordNotice}</p>
          )}
        </div>
      </section>
    </div>
  );
}
