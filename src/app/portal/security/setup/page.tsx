import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { TotpSetup } from "@/components/portal/TotpSetup";
import { safePortalNext } from "@/lib/portal/access";
import { logPortalFailure } from "@/lib/portal/log";
import { opensSensitiveFolders } from "@/lib/portal/security/factors";
import { createPortalServerClient } from "@/lib/portal/supabase/server";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Only people who can open sensitive folders see the day's-wait line. A failed read hides it. */
async function showSensitiveWait(): Promise<boolean> {
  try {
    const supabase = await createPortalServerClient();
    const { data, error } = await supabase.schema("portal").rpc("my_access");
    if (error) {
      logPortalFailure("setup access read", error);
      return false;
    }
    return opensSensitiveFolders(data?.[0]);
  } catch (err) {
    logPortalFailure("setup access read", err);
    return false;
  }
}

export default async function SecuritySetupPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safePortalNext(first((await searchParams).next));
  const wait = await showSensitiveWait();
  return (
    <AuthCard
      title="Set up two-step sign-in"
      intro="Each time you sign in, you’ll also enter a code from an app on your phone. It keeps the portal safe if your password ever gets out."
      footer={<SignOutButton />}
    >
      <TotpSetup next={next} showSensitiveWait={wait} />
    </AuthCard>
  );
}
