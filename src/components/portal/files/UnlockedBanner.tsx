"use client";

// The bar across an unlocked sensitive folder. It shows when the folder locks
// (database time, Toronto clock) and a "Lock now" button. At lockAt it hides
// what it wraps, says the folder locked again and refreshes, so the server
// renders the unlock screen. The server locks on its own either way: the timer
// only keeps the screen honest.
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import { lockSensitiveFolders } from "@/lib/portal/files/unlock";
import { Button } from "../ui";
import { BannerNoticeContext } from "./BannerNotice";
import { LockMark } from "./LockMark";
import { useViewAs } from "../view-as/ViewAsContext";

const GENERIC = "Something went wrong. Please try again.";
/** Extra refreshes after lockAt, in case the server still saw the unlock as live. */
const FOLLOW_UP_MS = [3_000, 10_000] as const;

type Props = {
  /** When the unlock ends, as an ISO time. */
  lockAt: string;
  /** Dev preview only: never calls the server or refreshes. */
  preview?: boolean;
  /** Shown instead of the list once the folder locks again: the code form. */
  lockedCard?: ReactNode;
  /** A notice to show from the start (dev preview of the record-full state). */
  notice?: string;
  children?: ReactNode;
};

export function UnlockedBanner({ lockAt, preview = false, lockedCard, notice: initialNotice, children }: Props) {
  // Never rendered while viewing (the folder stays locked then); Lock now is a write all the same.
  const { readOnly } = useViewAs();
  const router = useRouter();
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const parsed = Date.parse(lockAt) - Date.now();
    const wait = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    const timers = [
      window.setTimeout(() => {
        setLocked(true);
        if (!preview) router.refresh();
      }, wait),
      // A phone clock running ahead of the database can refresh while the
      // server still counts the unlock as live and renders this banner again
      // with the same lockAt. Ask again shortly after so the code screen comes.
      ...(preview ? [] : FOLLOW_UP_MS.map((ms) => window.setTimeout(() => router.refresh(), wait + ms))),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [lockAt, preview, router]);

  function lockNow() {
    setError(null);
    if (preview || readOnly) return;
    startTransition(async () => {
      let out: { ok: boolean; error?: string };
      try {
        out = await lockSensitiveFolders();
      } catch {
        out = { ok: false, error: GENERIC };
      }
      if (!out.ok) {
        setError(out.error ?? GENERIC);
        return;
      }
      setLocked(true);
      router.refresh();
    });
  }

  return (
    <>
      <div className="mt-4 rounded-lg bg-navy px-4 py-3 text-white shadow-sm sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p role="status" className="flex min-w-0 items-start gap-2 text-sm">
            <LockMark />
            <span className="min-w-0">{locked ? SENSITIVE_COPY.lockedAgain : SENSITIVE_COPY.unlockedBanner(new Date(lockAt))}</span>
          </p>
          {locked ? null : (
            <Button variant="primaryOnDark" disabled={pending || readOnly} onClick={lockNow}>
              {SENSITIVE_COPY.lockNow}
            </Button>
          )}
        </div>
        {error ? (
          <p role="alert" className="mt-2 text-sm text-gold">
            {error}
          </p>
        ) : null}
        {notice && !locked ? (
          <p role="alert" className="mt-2 text-sm text-gold">
            {notice}
          </p>
        ) : null}
      </div>
      {locked ? lockedCard ?? null : <BannerNoticeContext.Provider value={setNotice}>{children}</BannerNoticeContext.Provider>}
    </>
  );
}
