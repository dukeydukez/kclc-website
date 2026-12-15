"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { OnlineMe } from "@/lib/portal/online/presence";
import { useOnlinePresence } from "@/lib/portal/online/useOnlinePresence";

/**
 * Who's online for this viewer: a set of profile ids for admins, null for everyone else
 * (null means render nothing online-related). Exported raw so tests and dev previews can
 * provide a value without a Realtime connection.
 */
export const OnlineContext = createContext<ReadonlySet<string> | null>(null);

/** Joins "Online now" for the signed-in viewer and shares the result below it. */
export function OnlineProvider({ me, canSee, children }: { me: OnlineMe | null; canSee: boolean; children: ReactNode }) {
  const online = useOnlinePresence({ me, canSee });
  return <OnlineContext.Provider value={online}>{children}</OnlineContext.Provider>;
}

export function useOnline(): ReadonlySet<string> | null {
  return useContext(OnlineContext);
}
