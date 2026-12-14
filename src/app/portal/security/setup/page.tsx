import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { TotpSetup } from "@/components/portal/TotpSetup";
import { safePortalNext } from "@/lib/portal/access";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SecuritySetupPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safePortalNext(first((await searchParams).next));
  return (
    <AuthCard
      title="Set up two-step sign-in"
      intro="Each time you sign in, you’ll also enter a code from an app on your phone. It keeps the portal safe if your password ever gets out."
      footer={<SignOutButton />}
    >
      <TotpSetup next={next} />
    </AuthCard>
  );
}
