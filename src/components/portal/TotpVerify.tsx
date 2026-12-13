"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MFA_GENERIC, planTotpSetup } from "@/lib/portal/security/factors";
import { createPortalBrowserClient } from "@/lib/portal/supabase/browser";
import { TotpCodeForm } from "./TotpCodeForm";

type State = { kind: "loading" } | { kind: "ready"; factorId: string } | { kind: "error" };

/** Checks a code against the person's existing verified TOTP factor. */
export function TotpVerify({ next }: { next: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const listed = await createPortalBrowserClient().auth.mfa.listFactors();
        if (listed.error) throw listed.error;
        const { verifiedId } = planTotpSetup(listed.data.all);
        if (!verifiedId) {
          router.replace(`/portal/security/setup?next=${encodeURIComponent(next)}`);
          return;
        }
        setState({ kind: "ready", factorId: verifiedId });
      } catch {
        setState({ kind: "error" });
      }
    })();
  }, [next, router]);

  if (state.kind === "loading") return <p role="status" className="text-center text-sm text-subtext">One moment…</p>;
  if (state.kind === "error") {
    return (
      <p role="alert" className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
        {MFA_GENERIC} Refresh the page to try again.
      </p>
    );
  }
  return <TotpCodeForm factorId={state.factorId} next={next} submitLabel="Verify" />;
}
