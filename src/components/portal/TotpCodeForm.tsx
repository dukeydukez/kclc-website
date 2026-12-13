"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { isSixDigitCode, mfaErrorMessage } from "@/lib/portal/security/factors";
import { createPortalBrowserClient } from "@/lib/portal/supabase/browser";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = { factorId: string; next: string; submitLabel: string };

/** Six-digit code entry: challenge, then verify. On success the session is aal2. */
export function TotpCodeForm({ factorId, next, submitLabel }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s/g, "");
    if (!isSixDigitCode(code)) {
      setError("Enter the 6-digit code from your app.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const mfa = createPortalBrowserClient().auth.mfa;
      const challenge = await mfa.challenge({ factorId });
      if (challenge.error) throw challenge.error;
      const verified = await mfa.verify({ factorId, challengeId: challenge.data.id, code });
      if (verified.error) throw verified.error;
      router.refresh();
      router.replace(next);
    } catch (err) {
      setError(mfaErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      {error ? (
        <p role="alert" className="mb-4 rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
          {error}
        </p>
      ) : null}
      <label htmlFor="totp-code" className="mb-1 block text-sm font-semibold text-navy">
        6-digit code
      </label>
      <input
        id="totp-code"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        aria-invalid={error ? true : undefined}
        className={`mb-4 w-full rounded border bg-white px-3 py-2 text-center text-lg tracking-[0.4em] text-darktext ${error ? "border-burgundy" : "border-line"} ${FOCUS}`}
      />
      <button
        type="submit"
        disabled={busy}
        aria-disabled={busy}
        className={`w-full rounded bg-gold px-4 py-2.5 font-semibold text-navy hover:bg-gold-dark disabled:opacity-60 ${FOCUS}`}
      >
        {busy ? "Checking…" : submitLabel}
      </button>
    </form>
  );
}
