import { signOut } from "@/lib/portal/auth/actions";

/** Sign-out for pages a two-factor-blocked person can still reach. */
export function SignOutButton() {
  return (
    <form action={signOut}>
      <button
        type="submit"
        className="w-full rounded border border-navy bg-white px-4 py-2.5 font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      >
        Sign out
      </button>
    </form>
  );
}
