// Who a view was as, kept in this tab for the one reload after it runs out.
// The database stops naming the person once a view lapses, so the banner notes
// the short name just before its expiry reload and the ended notice reads it
// once. Only this tab: another tab that loads after the lapse shows the plain line.
import { z } from "zod";

export const ENDED_KEY = "portal:view-as-ended";

/** Older than this, the entry belongs to some earlier view: ignore it. */
const FRESH_MS = 2 * 60_000;

const entrySchema = z.object({ name: z.string().min(1).max(200), at: z.number() });

/** Notes who was viewed, just before the expiry reload. Storage can be off: then nothing is kept. */
export function rememberEndedView(name: string, now: number = Date.now()): void {
  try {
    sessionStorage.setItem(ENDED_KEY, JSON.stringify({ name, at: now }));
  } catch {
    // Private mode or storage off: the notice falls back to the plain line.
  }
}

/** The short name noted for the view that just ended, once; null when there isn't a fresh one. */
export function takeEndedView(now: number = Date.now()): string | null {
  try {
    const raw = sessionStorage.getItem(ENDED_KEY);
    sessionStorage.removeItem(ENDED_KEY);
    if (raw === null) return null;
    const entry = entrySchema.safeParse(JSON.parse(raw));
    if (!entry.success) return null;
    const age = now - entry.data.at;
    return age >= 0 && age <= FRESH_MS ? entry.data.name : null;
  } catch {
    return null;
  }
}
