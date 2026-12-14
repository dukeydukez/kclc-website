import { signOut } from "@/lib/portal/auth/actions";

const LOOKS = {
  /** Full-width, for pages a two-factor-blocked person can still reach. */
  block:
    "w-full rounded border border-navy bg-white px-4 py-2.5 font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy",
  /** On navy, inside the portal shell. */
  onNavy:
    "inline-flex min-h-11 items-center rounded px-3 text-sm font-semibold text-white/80 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold",
} as const;

export function SignOutButton({ look = "block" }: { look?: keyof typeof LOOKS }) {
  return (
    <form action={signOut}>
      <button type="submit" className={LOOKS[look]}>
        Sign out
      </button>
    </form>
  );
}
