"use client";

import { useEffect } from "react";
import { viewCookie } from "@/lib/portal/calendar/view-pref";

/** Saves the Month or Agenda tab someone chose, so the calendar opens there next time on this device. */
export function RememberView({ view }: { view: "month" | "agenda" }) {
  useEffect(() => {
    document.cookie = viewCookie(view, window.location.protocol === "https:");
  }, [view]);
  return null;
}
