"use client";

import { useEffect, useRef } from "react";
import { applyBadge } from "@/lib/portal/push/badge";
import { markSeen } from "@/lib/portal/seen/actions";
import { SEEN_EVENT, type SeenDetail } from "@/lib/portal/seen/events";
import type { SeenSection } from "@/lib/portal/seen/sections";
import { useViewAs } from "../view-as/ViewAsContext";

/**
 * Marks a section seen once when it opens, then tells the nav to clear its dot and sets the app badge. Renders nothing.
 * Does nothing while viewing as someone: what they've seen is theirs, and the write would be refused.
 */
export function MarkSeen({ section }: { section: SeenSection }) {
  const { readOnly } = useViewAs();
  const sent = useRef(false);
  useEffect(() => {
    if (readOnly || sent.current) return;
    sent.current = true;
    markSeen(section)
      .then((res) => {
        if (!res.ok) return;
        // Null when alerts are off or the count couldn't be read: the badge is left alone.
        void applyBadge(res.badge ?? null);
        const detail: SeenDetail = { sections: [section] };
        window.dispatchEvent(new CustomEvent(SEEN_EVENT, { detail }));
      })
      .catch(() => {
        // The call itself failed (network, deploy skew). Stay quiet; the dot just stays.
      });
  }, [section, readOnly]);
  return null;
}
