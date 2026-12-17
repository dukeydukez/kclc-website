import { notFound } from "next/navigation";
import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { TotpSetup } from "@/components/portal/TotpSetup";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=wait (default) shows the one-day-wait line, as a sensitive-folder member sees it; ?state=nowait hides it.
// TotpSetup runs from fixture props: no Supabase, no real factor.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// A grey square stands in for the QR code.
const QR = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="176" height="176"><rect width="176" height="176" fill="#e6e6e6"/><path d="M0 0h56v56H0zM120 0h56v56h-56zM0 120h56v56H0z" fill="#131537"/></svg>')}`;
const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

export default async function SecuritySetupPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const wait = (await searchParams).state !== "nowait";
  return (
    <AuthCard
      title="Set up two-step sign-in"
      intro="Each time you sign in, you’ll also enter a code from an app on your phone. It keeps the portal safe if your password ever gets out."
      footer={<SignOutButton />}
    >
      <TotpSetup next="/portal" showSensitiveWait={wait} preview={{ qrCode: QR, secret: SECRET }} />
    </AuthCard>
  );
}
