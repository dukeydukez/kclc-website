"use client";

// Saves the plan draft 1,500 ms after the last change, and straight away when
// the page is hidden or left. Every change is also kept on this device until a
// save succeeds, so a lost connection or a stale revision never loses typing.
// One save at a time: a change made during a save queues one more. A conflict,
// or a refusal flagged `stop` (a Final plan, a plan that isn't theirs), stops
// autosaving until the page is reloaded. Copies are kept per person and
// ministry, and every one is cleared on sign-out.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlanContent } from "@/lib/portal/plans/content";

export const SAVE_DELAY_MS = 1_500;

export type AutosaveState = "idle" | "saving" | "saved" | "error" | "conflict";
export type SaveOutcome = { ok: true; revision: number; savedAt: string } | { ok: false; error: string; conflict?: true; stop?: true };
export type SaveDraft = (input: { ministryId: string; revision: number; content: PlanContent }) => Promise<SaveOutcome>;
/** What flush() ends with: whether everything typed is saved, and the revision to submit at. */
export type FlushOutcome = { ok: boolean; revision: number };
export type DeviceCopy = { revision: number; content: PlanContent; at: string };

const PREFIX = "kclc-plan-draft:";
export const draftKey = (userId: string, ministryId: string) => `${PREFIX}${userId}:${ministryId}`;
/** Before copies were kept per person. Never offered; removed when the editor opens. */
const legacyKey = (ministryId: string) => `${PREFIX}${ministryId}`;

// Storage can be missing (server render) or throw (private mode, quota). Never let it break the editor.
export function readDeviceCopy(userId: string, ministryId: string): DeviceCopy | null {
  try {
    if (typeof window === "undefined") return null;
    window.localStorage.removeItem(legacyKey(ministryId));
    const raw = window.localStorage.getItem(draftKey(userId, ministryId));
    if (!raw) return null;
    const copy = JSON.parse(raw) as Partial<DeviceCopy> | null;
    if (!copy || typeof copy.at !== "string" || typeof copy.revision !== "number" || typeof copy.content !== "object" || !copy.content) return null;
    return copy as DeviceCopy;
  } catch {
    return null;
  }
}

function writeDeviceCopy(userId: string, ministryId: string, copy: DeviceCopy): void {
  try {
    window.localStorage.setItem(draftKey(userId, ministryId), JSON.stringify(copy));
  } catch {
    // Storage refused: the server save still runs.
  }
}

export function clearDeviceCopy(userId: string, ministryId: string): void {
  try {
    window.localStorage.removeItem(draftKey(userId, ministryId));
  } catch {
    // Nothing to clear.
  }
}

/** Sign-out: no plan text stays on a shared computer. */
export function clearAllDeviceCopies(): void {
  try {
    const keys = Object.keys(window.localStorage).filter((k) => k.startsWith(PREFIX));
    for (const k of keys) window.localStorage.removeItem(k);
  } catch {
    // Nothing to clear.
  }
}

export function useAutosave({
  userId,
  ministryId,
  revision,
  content,
  save,
  onSaved,
}: {
  userId: string;
  ministryId: string;
  revision: number;
  content: PlanContent;
  save: SaveDraft;
  /** Called after each save the server accepts. */
  onSaved?: () => void;
}): { state: AutosaveState; error?: string; flush: () => Promise<FlushOutcome>; markConflict: () => void } {
  const [state, setState] = useState<AutosaveState>("idle");
  // The refusal's copy; undefined when the save never reached the server.
  const [error, setError] = useState<string>();
  const revisionRef = useRef(revision);
  const contentRef = useRef(content);
  const saveRef = useRef(save);
  const onSavedRef = useRef(onSaved);
  const changeCount = useRef(0);
  const savedCount = useRef(0);
  const inFlight = useRef<Promise<FlushOutcome> | null>(null);
  const stopped = useRef(false);
  const lastOk = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    saveRef.current = save;
    onSavedRef.current = onSaved;
  }, [save, onSaved]);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const runSave = useCallback(async (): Promise<FlushOutcome> => {
    // One save at a time: wait for the one in flight, then save whatever is still unsaved.
    while (inFlight.current) await inFlight.current;
    if (stopped.current) return { ok: false, revision: revisionRef.current };
    if (changeCount.current === savedCount.current) return { ok: lastOk.current, revision: revisionRef.current };

    const sentCount = changeCount.current;
    setState("saving");
    const attempt = (async (): Promise<FlushOutcome> => {
      let out: SaveOutcome | null;
      try {
        out = await saveRef.current({ ministryId, revision: revisionRef.current, content: contentRef.current });
      } catch {
        out = null;
      }
      if (out?.ok) {
        revisionRef.current = out.revision;
        savedCount.current = sentCount;
        lastOk.current = true;
        if (changeCount.current === sentCount) clearDeviceCopy(userId, ministryId);
        // Typing is still waiting: the copy now belongs to the revision this save made,
        // so a tab closed before the next save doesn't read as someone else's save.
        else writeDeviceCopy(userId, ministryId, { revision: out.revision, content: contentRef.current, at: new Date().toISOString() });
        setError(undefined);
        setState("saved");
        onSavedRef.current?.();
        return { ok: true, revision: out.revision };
      }
      lastOk.current = false;
      if (out?.conflict || out?.stop) stopped.current = true;
      setError(out?.error);
      setState(out?.conflict ? "conflict" : "error");
      return { ok: false, revision: revisionRef.current };
    })();
    inFlight.current = attempt.finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }, [userId, ministryId]);

  // Each change: keep it on this device and restart the delay. The content the hook
  // started with isn't a change, so mounting (twice, in Strict Mode) saves nothing.
  useEffect(() => {
    if (content === contentRef.current) return;
    contentRef.current = content;
    changeCount.current += 1;
    writeDeviceCopy(userId, ministryId, { revision: revisionRef.current, content, at: new Date().toISOString() });
    if (stopped.current) return;
    clearTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      void runSave();
    }, SAVE_DELAY_MS);
  }, [content, userId, ministryId, runSave]);

  useEffect(() => {
    const now = () => {
      clearTimer();
      void runSave();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") now();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", now);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", now);
      clearTimer();
    };
  }, [runSave]);

  const flush = useCallback(() => {
    clearTimer();
    return runSave();
  }, [runSave]);

  /** A conflict found elsewhere (submit): stop autosaving and keep the device copy. */
  const markConflict = useCallback(() => {
    stopped.current = true;
    clearTimer();
    setState("conflict");
  }, []);

  return { state, error, flush, markConflict };
}
