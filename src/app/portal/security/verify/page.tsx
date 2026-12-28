import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { TotpVerify } from "@/components/portal/TotpVerify";
import { HiddenWhileViewing } from "@/components/portal/view-as/HiddenWhileViewing";
import { safePortalNext } from "@/lib/portal/access";
import { getPortalViewer } from "@/lib/portal/view-as/viewer";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SecurityVerifyPage({ searchParams }: { searchParams: SearchParams }) {
  // Their two-step factors and recovery are private while viewing as them.
  const viewingAs = (await getPortalViewer())?.viewingAs;
  if (viewingAs) return <HiddenWhileViewing firstName={viewingAs.firstName} />;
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
