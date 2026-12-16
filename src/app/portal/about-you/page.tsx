import { connection } from "next/server";
import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { AboutYouForm } from "@/components/portal/birthdays/AboutYouForm";
import { Alert } from "@/components/portal/ui";
import { safePortalNext } from "@/lib/portal/access";
import { loadMyDetails } from "@/lib/portal/birthdays/load";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const INTRO = "So we can greet you the way the church does, and remember your day. You can change your answers any time on My account.";
const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const LOAD_FAILED = "We couldn\u2019t load this page. Please refresh or try again later.";

/** The one-time About you screen. The proxy sends unanswered staff here and away again once they answer. */
export default async function AboutYouPage({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const { next } = await searchParams;
  const safeNext = safePortalNext(first(next));
  const loaded = await loadMyDetails();
  return (
    <AuthCard title="About you" intro={INTRO} footer={<SignOutButton />}>
      {loaded.kind === "ok" ? (
        <AboutYouForm mode="gate" fullName={loaded.fullName} initial={loaded.details} next={safeNext} />
      ) : (
        <Alert>{loaded.kind === "signed_out" ? SIGNED_OUT : LOAD_FAILED}</Alert>
      )}
    </AuthCard>
  );
}
