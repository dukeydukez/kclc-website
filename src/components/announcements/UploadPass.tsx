"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { TURNSTILE_ACTION, passExpiry } from "@/lib/announcements/upload-pass-shared";

/** Public site key, set in Vercel. Without it there's no check and uploads need no pass. */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
/** Refresh a pass with less than this left, so a long upload doesn't start on a dying pass. */
const REFRESH_MARGIN_MS = 2 * 60 * 1000;
const LOAD_FAILED = "The security check couldn’t load. Check your connection and try again.";
const CHECK_FAILED = "The security check didn’t pass. Please try again.";

type Status = "idle" | "checking" | "failed";
type Waiter = { resolve: (pass: string | null) => void; reject: (error: Error) => void };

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
  onWidgetError: () => void;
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
  onWidgetError: () => {},
};

const Context = createContext<UploadPassContext>(noCheck);
export const useUploadPass = () => useContext(Context);

/**
 * Runs Cloudflare Turnstile once, the first time a file is picked, and swaps the
 * token for an upload pass that covers every file on the form for 30 minutes.
 */
export function UploadPassProvider({ children }: { children: ReactNode }) {
  const pass = useRef<string | null>(null);
  const noPassNeeded = useRef(!SITE_KEY);
  const waiters = useRef<Waiter[]>([]);
  const checking = useRef(false);
  const [owner, setOwner] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [round, setRound] = useState(0);
  const [interactive, setInteractive] = useState(false);

  const settle = useCallback((outcome: { pass: string | null } | { error: string }) => {
    const pending = waiters.current;
    waiters.current = [];
    checking.current = false;
    setInteractive(false);
    setStatus("error" in outcome ? "failed" : "idle");
    pending.forEach((w) => ("error" in outcome ? w.reject(new Error(outcome.error)) : w.resolve(outcome.pass)));
  }, []);

  const getPass = useCallback((fieldId: string) => {
    if (noPassNeeded.current) return Promise.resolve(null);
    if (pass.current && passExpiry(pass.current) - Date.now() > REFRESH_MARGIN_MS) {
      return Promise.resolve(pass.current);
    }
    return new Promise<string | null>((resolve, reject) => {
      waiters.current = [...waiters.current, { resolve, reject }];
      if (checking.current) return;
      checking.current = true;
      setOwner(fieldId);
      setStatus("checking");
      setRound((r) => r + 1);
    });
  }, []);

  const onToken = useCallback(
    async (token: string) => {
      try {
        const res = await fetch("/api/announcements/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const json = (await res.json().catch(() => ({}))) as { required?: boolean; pass?: string; error?: string };
        if (!res.ok) return settle({ error: json.error ?? CHECK_FAILED });
        if (json.required === false) {
          noPassNeeded.current = true;
          return settle({ pass: null });
        }
        if (!json.pass) return settle({ error: CHECK_FAILED });
        pass.current = json.pass;
        settle({ pass: json.pass });
      } catch {
        settle({ error: LOAD_FAILED });
      }
    },
    [settle],
  );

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
      setInteractive,
      onToken: (token) => void onToken(token),
      onWidgetError: () => settle({ error: LOAD_FAILED }),
    }),
    [getPass, interactive, onToken, owner, round, settle, status],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/**
 * Where the check lives while it runs. Invisible for almost everyone; Cloudflare
 * shows a checkbox here, under the field the person is using, only when unsure.
 */
export function UploadCheck({ fieldId }: { fieldId: string }) {
  const { owner, status, round, setInteractive, onToken, onWidgetError } = useUploadPass();
  if (!SITE_KEY || owner !== fieldId || status !== "checking") return null;
  return (
    <div className="mt-3">
      <Turnstile
        key={round}
        siteKey={SITE_KEY}
        options={{ action: TURNSTILE_ACTION, appearance: "interaction-only", size: "flexible", theme: "light" }}
        onSuccess={onToken}
        onError={onWidgetError}
        onExpire={onWidgetError}
        onBeforeInteractive={() => setInteractive(true)}
        onAfterInteractive={() => setInteractive(false)}
      />
    </div>
  );
}
