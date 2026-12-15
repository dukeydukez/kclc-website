// Pure rules for "Online now": one private Realtime Presence channel for all approved staff.

/** The one Realtime topic every portal tab joins. RLS on realtime.messages guards it. */
export const ONLINE_TOPIC = "portal:online";

/** A tab hidden this long stops announcing itself until it's visible again. */
export const HIDDEN_UNTRACK_MS = 600_000;

/** Window event fired after the viewer saves their "Show me online" switch. */
export const ONLINE_PREF_EVENT = "portal:online-pref";

export type OnlinePrefDetail = { showOnline: boolean };

/** The signed-in viewer as the shell knows them; null when signed out or on failure. */
export type OnlineMe = { id: string; showOnline: boolean };

/** Profile ids with at least one open tab, never the viewer. */
export function onlineIds(state: Record<string, unknown[]>, selfId: string): ReadonlySet<string> {
  return new Set(Object.keys(state).filter((id) => id !== selfId && (state[id]?.length ?? 0) > 0));
}
