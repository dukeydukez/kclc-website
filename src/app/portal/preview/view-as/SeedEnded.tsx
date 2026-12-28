"use client";

import { useEffect } from "react";
import { rememberEndedView } from "@/components/portal/view-as/ended";

/** Preview only: notes a name as the banner does before its expiry reload. Render before the notice. */
export function SeedEnded({ name }: { name: string }) {
  useEffect(() => rememberEndedView(name), [name]);
  return null;
}
