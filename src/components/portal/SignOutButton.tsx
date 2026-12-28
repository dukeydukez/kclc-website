"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { signOut } from "@/lib/portal/auth/actions";
import { applyBadge } from "@/lib/portal/push/badge";
import {
  PUSH_CHANGED_EVENT,
  type SubscriptionJson,
  clearLocalOptIn,
  currentSubscription,
  subscriptionJson,
  unsubscribeQuietly,
} from "./push/browser";
import { clearAllDeviceCopies } from "./plans/useAutosave";
import { postExit } from "./view-as/exit";
import { useViewAs } from "./view-as/ViewAsContext";

const LOOKS = {
  /** Full-width, for pages a two-factor-blocked person can still reach. */
  block:
    "min-h-11 w-full rounded border border-navy bg-white px-4 py-2.5 font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy",
  /** On navy, inside the portal shell. */
  onNavy:
    "inline-flex min-h-11 items-center rounded px-3 text-sm font-semibold text-white/80 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold",
} as const;

/**
 * This device's alert subscription, if there is one. Read only when a worker is
 * already registered: Sign out also shows on pages outside the shell (pending,
 * security), where it must never register or wait for one.
 */
function useDeviceSubscription(active: boolean) {
  const subscription = useRef<PushSubscription | null>(null);
  const [fields, setFields] = useState<SubscriptionJson | null>(null);
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    if (typeof sw.getRegistration !== "function") return;
    let live = true;
    let latest = 0;
    // Read on mount and again whenever alerts change in this visit (turned on or off
    // on Home or Account, or a handover): the shell's button mounts once per full load.
    const read = () => {
      const mine = ++latest;
      sw.getRegistration("/portal")
        .then((registration) => currentSubscription(registration ?? null))
        .then((sub) => {
          if (!live || mine !== latest) return;
          subscription.current = sub;
          setFields(sub ? subscriptionJson(sub) : null);
        })
        .catch(() => {
          // No subscription to forget; sign-out works as before.
        });
    };
    read();
    window.addEventListener(PUSH_CHANGED_EVENT, read);
    return () => {
      live = false;
      window.removeEventListener(PUSH_CHANGED_EVENT, read);
    };
  }, [active]);
  return { subscription, fields };
}

/** `preview`: the fixture previews render the button but never sign anyone out. */
export function SignOutButton({ look = "block", preview = false }: { look?: keyof typeof LOOKS; preview?: boolean }) {
  const { subscription, fields } = useDeviceSubscription(!preview);
  const { firstName: viewingAs } = useViewAs();
  const formRef = useRef<HTMLFormElement>(null);
  // Set once the view has been ended (or the attempt failed), so the second submit goes through.
  const exited = useRef(false);
  if (preview) {
    return (
      <button type="button" className={LOOKS[look]}>
        Sign out
      </button>
    );
  }
  // Plan text kept on this device goes with the session, before the server signs them out.
  // A tapped Sign out also ends this device's alerts: the server forgets the row from the
  // hidden fields, and the device unsubscribes here. Neither step holds up the submit.
  //
  // While viewing as someone, the proxy refuses the sign-out action (a POST), so the view
  // ends first through the exit route, then the form submits again. A failed exit
  // still signs out: the view row belongs to this session and goes with it.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (viewingAs !== null && !exited.current) {
      e.preventDefault();
      const form = formRef.current;
      void postExit("sign_out")
        .catch(() => undefined)
        .finally(() => {
          exited.current = true;
          form?.requestSubmit();
        });
      return;
    }
    clearAllDeviceCopies();
    clearLocalOptIn();
    void unsubscribeQuietly(subscription.current);
    void applyBadge(0);
  };
  return (
    <form ref={formRef} action={signOut} onSubmit={onSubmit}>
      <input type="hidden" name="push_endpoint" value={fields?.endpoint ?? ""} />
      <input type="hidden" name="push_p256dh" value={fields?.keys.p256dh ?? ""} />
      <input type="hidden" name="push_auth" value={fields?.keys.auth ?? ""} />
      <button type="submit" className={LOOKS[look]}>
        Sign out
      </button>
    </form>
  );
}
