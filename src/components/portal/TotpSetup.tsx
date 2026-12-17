"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import { MFA_GENERIC, planTotpSetup } from "@/lib/portal/security/factors";
import { createPortalBrowserClient } from "@/lib/portal/supabase/browser";
import { TotpCodeForm } from "./TotpCodeForm";

type State =
  | { kind: "loading" }
  | { kind: "ready"; factorId: string; qrCode: string; secret: string }
  | { kind: "error" };

/** Enrols a new TOTP factor: QR code, secret and the first code. */
/** showSensitiveWait: the person can open sensitive folders, so warn about the day's wait. */
/**
 * `preview` runs the screen from fixture props with no Supabase call. Never pass it outside /portal/preview:
 * it skips enrolment, so nothing would be set up.
 */
export function TotpSetup({ next, showSensitiveWait, preview }: { next: string; showSensitiveWait: boolean; preview?: { qrCode: string; secret: string } }) {
  const router = useRouter();
  const [state, setState] = useState<State>(preview ? { kind: "ready", factorId: "preview", ...preview } : { kind: "loading" });
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // Strict Mode runs effects twice in development; enrol once.
    if (preview || started.current) return;
    started.current = true;
    (async () => {
      try {
        const mfa = createPortalBrowserClient().auth.mfa;
        const listed = await mfa.listFactors();
        if (listed.error) throw listed.error;
        const plan = planTotpSetup(listed.data.all);
        if (plan.verifiedId) {
          router.replace(`/portal/security/verify?next=${encodeURIComponent(next)}`);
          return;
        }
        // Supabase limits unverified factors, so clear abandoned attempts first.
        for (const factorId of plan.staleIds) {
          const removed = await mfa.unenroll({ factorId });
          if (removed.error) throw removed.error;
        }
        const enrolled = await mfa.enroll({ factorType: "totp" });
        if (enrolled.error) throw enrolled.error;
        setState({
          kind: "ready",
          factorId: enrolled.data.id,
          qrCode: enrolled.data.totp.qr_code,
          secret: enrolled.data.totp.secret,
        });
      } catch {
        setState({ kind: "error" });
      }
    })();
  }, [next, router, preview]);

  if (state.kind === "loading") return <p role="status" className="text-center text-sm text-subtext">Getting your code ready…</p>;
  if (state.kind === "error") {
    return (
      <p role="alert" className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
        {MFA_GENERIC} Refresh the page to start again.
      </p>
    );
  }

  async function copySecret(secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div>
      <ol className="mb-5 list-decimal space-y-2 pl-5 text-sm text-darktext">
        <li>Open an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password.</li>
        <li>Scan this QR code, or type the setup key into the app.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {/* Supabase signs out the person's other sessions still at aal1 on the first verify. */}
      <p className={`-mt-2 text-sm text-subtext ${showSensitiveWait ? "mb-2" : "mb-5"}`}>
        Finishing setup signs you out on other devices that haven’t done this step.
      </p>
      {showSensitiveWait ? <p className="mb-5 text-sm text-subtext">{SENSITIVE_COPY.newFactorWait}</p> : null}
      <div className="mb-4 flex justify-center">
        {/* Supabase returns the QR code as an SVG data URI. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={state.qrCode} alt="QR code for your authenticator app" width={192} height={192} className="rounded border border-silver bg-white p-2" />
      </div>
      <div className="mb-6 text-center">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-subtext">Setup key</p>
        <code className="block break-all rounded bg-offwhite px-3 py-2 font-mono text-sm text-navy select-all">{state.secret}</code>
        <button
          type="button"
          onClick={() => copySecret(state.secret)}
          className="mt-2 inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-sm font-semibold text-burgundy underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
        >
          {copied ? "Copied" : "Copy setup key"}
        </button>
      </div>
      <TotpCodeForm factorId={state.factorId} next={next} submitLabel="Turn on two-step sign-in" />
    </div>
  );
}
