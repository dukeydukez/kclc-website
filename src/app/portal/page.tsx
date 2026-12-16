import { HomeView } from "@/components/portal/home/HomeView";
import { Alert, pageClass } from "@/components/portal/ui";
import { loadHome } from "@/lib/portal/home/load";

export const dynamic = "force-dynamic";

export default async function PortalHomePage() {
  const load = await loadHome();
  if (load.kind === "error") {
    return (
      <div className={pageClass()}>
        <h1 className="mb-4 font-[family-name:var(--font-display)] text-3xl text-navy">Good to see you</h1>
        <Alert>We couldn’t load your home page. Please refresh or try again later.</Alert>
      </div>
    );
  }
  return <HomeView data={load.data} push={load.push} />;
}
