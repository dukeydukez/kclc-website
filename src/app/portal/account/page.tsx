import { redirect } from "next/navigation";
import { AccountScreen } from "@/components/portal/account/AccountScreen";
import { loadAccount } from "@/lib/portal/account/load";

export default async function AccountPage() {
  const loaded = await loadAccount();
  if (loaded.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent("/portal/account")}`);
  return <AccountScreen loaded={loaded} />;
}
