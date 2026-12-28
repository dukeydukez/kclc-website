"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { ViewAsBanner } from "@/lib/portal/view-as/state";

const ViewAsContext = createContext<ViewAsBanner | null>(null);

/** Shares the live view (or null) with every client component below the portal frame. */
export function ViewAsProvider({ value, children }: { value: ViewAsBanner | null; children: ReactNode }) {
  return <ViewAsContext.Provider value={value}>{children}</ViewAsContext.Provider>;
}

export type ViewAsState = { readOnly: boolean; firstName: string | null };

const NOT_VIEWING: ViewAsState = { readOnly: false, firstName: null };

/**
 * Whether this screen is a Super Admin's read-only view of someone else's portal.
 * Write controls disable themselves (or hide) and say so with ReadOnlyNote. The
 * proxy and the database refuse the write anyway; this keeps the screen honest.
 */
export function useViewAs(): ViewAsState {
  const value = useContext(ViewAsContext);
  return value ? { readOnly: true, firstName: value.firstName } : NOT_VIEWING;
}
