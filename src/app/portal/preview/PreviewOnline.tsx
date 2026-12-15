"use client";

import { type ReactNode, useMemo } from "react";
import { OnlineContext } from "@/components/portal/online/OnlineContext";
import { previewOnline } from "./online";
import { PREVIEW_VIEWER } from "./viewer";

/**
 * Fakes "Online now" on the dev-only previews from ?online=. A client component, because
 * a server page can't render a client context's Provider directly.
 */
export function PreviewOnline({ online, children }: { online: string | string[] | undefined; children: ReactNode }) {
  const ids = useMemo(() => previewOnline(online, PREVIEW_VIEWER.id), [online]);
  return <OnlineContext.Provider value={ids}>{children}</OnlineContext.Provider>;
}
