// Tells this browser's other portal tabs that a view started or ended, so they
// reload. Without it a tab left open stays on the admin's own controls while
// the session reads as someone else (or the reverse) until its next full load.
// One channel per tab: a BroadcastChannel never hears its own messages, so the
// tab that started or ended the view doesn't reload itself mid-navigation.

export const VIEW_AS_CHANNEL = "portal-view-as";

export type ViewChange = "started" | "ended";

const isViewChange = (data: unknown): data is ViewChange => data === "started" || data === "ended";

let shared: { ctor: typeof BroadcastChannel; channel: BroadcastChannel } | null = null;

/** This tab's channel, or null where the browser has no BroadcastChannel. */
function channel(): BroadcastChannel | null {
  const ctor = typeof globalThis.BroadcastChannel === "function" ? globalThis.BroadcastChannel : null;
  if (!ctor) return null;
  if (shared?.ctor !== ctor) shared = { ctor, channel: new ctor(VIEW_AS_CHANNEL) };
  return shared.channel;
}

/** Best effort: a failed post never blocks the exit or the start. */
export function announceViewChange(change: ViewChange): void {
  try {
    channel()?.postMessage(change);
  } catch {
    // Another tab picks the change up on its next full load instead.
  }
}

/** Calls `onChange` when another tab starts or ends a view. Returns the unsubscribe. */
export function listenForViewChanges(onChange: () => void): () => void {
  const ch = channel();
  if (!ch) return () => {};
  const listener = (event: MessageEvent) => {
    if (isViewChange(event.data)) onChange();
  };
  ch.addEventListener("message", listener);
  return () => ch.removeEventListener("message", listener);
}
