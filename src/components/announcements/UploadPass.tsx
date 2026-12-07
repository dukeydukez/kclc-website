"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TURNSTILE_ACTION, passExpiry } from "@/lib/announcements/upload-pass-shared";

/** Public site key, set in Vercel. Without it there's no check and uploads need no pass. */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
/** Refresh a pass with less than this left, so a long upload doesn't start on a dying pass. */
const REFRESH_MARGIN_MS = 2 * 60 * 1000;
/** A check that hasn't finished by now (blocked script, stalled network) fails with a way out. */
export const CHECK_TIMEOUT_MS = 30 * 1000;

export const LOAD_FAILED =
  "The security check couldn’t load. If you use an ad blocker, pause it for this page, then tap Retry.";
export const CHECK_FAILED = "The security check didn’t pass. Please try again.";
export const CHECK_INTERRUPTED = "The security check was interrupted. Tap Retry.";

type Status = "idle" | "checking" | "failed";
type Waiter = { resolve: (pass: string | null) => void; reject: (error: Error) => void };
type Outcome = { pass: string | null } | { error: string };

interface UploadPassContext {
  /** Resolves with a pass to send as `clientPayload`, or null when no pass is needed. */
  getPass: (fieldId: string) => Promise<string | null>;
  /** Forget the current pass, so the next upload earns a fresh one. */
  invalidate: () => void;
  owner: string | null;
  status: Status;
  round: number;
  /** Cloudflare is showing its checkbox and waiting for a tick. */
  interactive: boolean;
  setInteractive: (value: boolean) => void;
  onToken: (token: string) => void;
  /** Ends the current round with an error; a no-op once the round is over. */
  fail: (message: string) => void;
}

const noCheck: UploadPassContext = {
  getPass: async () => null,
  invalidate: () => {},
  owner: null,
  status: "idle",
  round: 0,
  interactive: false,
  setInteractive: () => {},
  onToken: () => {},
  fail: () => {},
};

const Context = createContext<UploadPassContext>(noCheck);
export const useUploadPass = () => useContext(Context);

/**
 * Runs Cloudflare Turnstile once, the first time a file is picked, and swaps the
 * token for an upload pass that covers every file on the form for 30 minutes.
 * Every round ends: with a pass, an error, a timeout, or its widget unmounting.
 */
export function UploadPassProvider({ children }: { children: ReactNode }) {
  const pass = useRef<string | null>(null);
  const noPassNeeded = useRef(!SITE_KEY);
  const waiters = useRef<Waiter[]>([]);
  const activeRound = useRef<number | null>(null);
  const roundCounter = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [owner, setOwner] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [round, setRound] = useState(0);
  const [interactive, setInteractive] = useState(false);

  /** Settles every waiter of `forRound`. Outcomes from an earlier round are ignored. */
  const settle = useCallback((forRound: number, outcome: Outcome) => {
    if (activeRound.current !== forRound) return;
    activeRound.current = null;
    clearTimeout(timer.current);
    const pending = waiters.current;
    waiters.current = [];
    setInteractive(false);
    setStatus("error" in outcome ? "failed" : "idle");
    pending.forEach((w) => ("error" in outcome ? w.reject(new Error(outcome.error)) : w.resolve(outcome.pass)));
  }, []);

  const getPass = useCallback(
    (fieldId: string) => {
      if (noPassNeeded.current) return Promise.resolve(null);
      if (pass.current && passExpiry(pass.current) - Date.now() > REFRESH_MARGIN_MS) {
        return Promise.resolve(pass.current);
      }
      return new Promise<string | null>((resolve, reject) => {
        waiters.current = [...waiters.current, { resolve, reject }];
        if (activeRound.current !== null) return;
        const next = ++roundCounter.current;
        activeRound.current = next;
        timer.current = setTimeout(() => settle(next, { error: LOAD_FAILED }), CHECK_TIMEOUT_MS);
        setOwner(fieldId);
        setStatus("checking");
        setRound(next);
      });
    },
    [settle],
  );

  const onToken = useCallback(
    async (token: string) => {
      const forRound = activeRound.current;
      if (forRound === null) return;
      try {
        const res = await fetch("/api/announcements/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const json = (await res.json().catch(() => ({}))) as { required?: boolean; pass?: string; error?: string };
        if (!res.ok) return settle(forRound, { error: json.error ?? CHECK_FAILED });
        if (json.required === false) {
          noPassNeeded.current = true;
          return settle(forRound, { pass: null });
        }
        if (!json.pass) return settle(forRound, { error: CHECK_FAILED });
        pass.current = json.pass;
        settle(forRound, { pass: json.pass });
      } catch {
        settle(forRound, { error: LOAD_FAILED });
      }
    },
    [settle],
  );

  const fail = useCallback(
    (message: string) => {
      if (activeRound.current !== null) settle(activeRound.current, { error: message });
    },
    [settle],
  );

  // Once Cloudflare shows its checkbox, a person is deciding: stop our clock and
  // let Cloudflare's own timeout end the round if they walk away.
  const markInteractive = useCallback(
    (value: boolean) => {
      clearTimeout(timer.current);
      const forRound = activeRound.current;
      // Ticked: restart our clock for Cloudflare's finish and the /verify call.
      if (!value && forRound !== null) {
        timer.current = setTimeout(() => settle(forRound, { error: LOAD_FAILED }), CHECK_TIMEOUT_MS);
      }
      setInteractive(value);
    },
    [settle],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  const value = useMemo<UploadPassContext>(
    () => ({
      getPass,
      invalidate: () => {
        pass.current = null;
      },
      owner,
      status,
      round,
      interactive,
      setInteractive: markInteractive,
      onToken: (token) => void onToken(token),
      fail,
    }),
    [fail, getPass, interactive, markInteractive, onToken, owner, round, status],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/**
 * Where the check lives while it runs. Invisible for almost everyone; Cloudflare
 * shows a checkbox here, under the field the person is using, only when unsure.
 */
export function UploadCheck({ fieldId }: { fieldId: string }) {
  const { owner, status, round, setInteractive, onToken, fail } = useUploadPass();
  const active = Boolean(SITE_KEY) && owner === fieldId && status === "checking";

  // If this field disappears mid-check (the member changed their design or voiceover
  // choice), the widget goes with it, so end the round and let waiting uploads retry.
  const failRef = useRef(fail);
  failRef.current = fail;
  useEffect(() => {
    if (!active) return;
    return () => failRef.current(CHECK_INTERRUPTED);
  }, [active]);

  if (!active) return null;
  return (
    <div className="mt-3">
      <Turnstile
        key={round}
        siteKey={SITE_KEY}
        options={{ action: TURNSTILE_ACTION, appearance: "interaction-only", size: "flexible", theme: "light" }}
        scriptOptions={{ onError: () => fail(LOAD_FAILED) }}
        onSuccess={onToken}
        onError={() => fail(LOAD_FAILED)}
        onExpire={() => fail(CHECK_INTERRUPTED)}
        onTimeout={() => fail(CHECK_INTERRUPTED)}
        onUnsupported={() => fail(LOAD_FAILED)}
        onBeforeInteractive={() => setInteractive(true)}
        onAfterInteractive={() => setInteractive(false)}
      />
    </div>
  );
}
