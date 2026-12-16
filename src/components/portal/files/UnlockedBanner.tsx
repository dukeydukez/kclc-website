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
import { LockMark } from "./LockMark";

const GENERIC = "Something went wrong. Please try again.";

type Props = {
  /** When the unlock ends, as an ISO time. */
  lockAt: string;
  /** Dev preview only: never calls the server or refreshes. */
  preview?: boolean;
  children?: ReactNode;
};

export function UnlockedBanner({ lockAt, preview = false, children }: Props) {
  const router = useRouter();
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const wait = Math.max(0, Date.parse(lockAt) - Date.now());
    const timer = window.setTimeout(() => {
      setLocked(true);
      if (!preview) router.refresh();
    }, Number.isFinite(wait) ? wait : 0);
    return () => window.clearTimeout(timer);
  }, [lockAt, preview, router]);

  function lockNow() {
    setError(null);
    if (preview) return;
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
            <Button variant="primaryOnDark" disabled={pending} onClick={lockNow}>
              {SENSITIVE_COPY.lockNow}
            </Button>
          )}
        </div>
        {error ? (
          <p role="alert" className="mt-2 text-sm text-gold">
            {error}
          </p>
        ) : null}
      </div>
      {locked ? null : children}
    </>
  );
}
