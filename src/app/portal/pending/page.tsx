import { AuthCard } from "@/components/portal/AuthCard";
import { signOut } from "@/lib/portal/auth/actions";

export default function PendingPage() {
  return (
    <AuthCard title="Thanks, you’re on the list">
      <div className="space-y-3 text-center text-darktext">
        <p>Your email is confirmed. An administrator will review your request and you’ll get an email once it’s approved.</p>
        <p className="text-sm text-subtext">Questions in the meantime? Speak with the church office.</p>
      </div>
      <form action={signOut} className="mt-6">
        <button
          type="submit"
          className="w-full rounded border border-navy bg-white px-4 py-2.5 font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
        >
          Sign out
        </button>
      </form>
    </AuthCard>
  );
}
