import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { TotpVerify } from "@/components/portal/TotpVerify";
import { safePortalNext } from "@/lib/portal/access";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SecurityVerifyPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safePortalNext(first((await searchParams).next));
  return (
    <AuthCard
      title="Enter your code"
      intro="Open your authenticator app and enter the 6-digit code for the KCLC Staff Portal."
      footer={<SignOutButton />}
    >
      <TotpVerify next={next} />
    </AuthCard>
  );
}
