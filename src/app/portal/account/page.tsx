import { redirect } from "next/navigation";
import { AccountScreen } from "@/components/portal/account/AccountScreen";
import { HiddenWhileViewing } from "@/components/portal/view-as/HiddenWhileViewing";
import { loadAccount } from "@/lib/portal/account/load";
import { getPortalViewer } from "@/lib/portal/view-as/viewer";

export default async function AccountPage() {
  // Private while viewing as someone: their email choices, calendar link, alerts and two-step.
  const viewingAs = (await getPortalViewer())?.viewingAs;
  if (viewingAs) return <HiddenWhileViewing firstName={viewingAs.firstName} />;
  const loaded = await loadAccount();
  if (loaded.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent("/portal/account")}`);
  return <AccountScreen loaded={loaded} />;
}
