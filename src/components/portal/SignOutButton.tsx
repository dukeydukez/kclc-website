"use client";

import { signOut } from "@/lib/portal/auth/actions";
import { clearAllDeviceCopies } from "./plans/useAutosave";

const LOOKS = {
  /** Full-width, for pages a two-factor-blocked person can still reach. */
  block:
    "w-full rounded border border-navy bg-white px-4 py-2.5 font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy",
  /** On navy, inside the portal shell. */
  onNavy:
    "inline-flex min-h-11 items-center rounded px-3 text-sm font-semibold text-white/80 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold",
} as const;

/** `preview`: the fixture previews render the button but never sign anyone out. */
export function SignOutButton({ look = "block", preview = false }: { look?: keyof typeof LOOKS; preview?: boolean }) {
  if (preview) {
    return (
      <button type="button" className={LOOKS[look]}>
        Sign out
      </button>
    );
  }
  return (
    // Plan text kept on this device goes with the session, before the server signs them out.
    <form action={signOut} onSubmit={clearAllDeviceCopies}>
      <button type="submit" className={LOOKS[look]}>
        Sign out
      </button>
    </form>
  );
}
