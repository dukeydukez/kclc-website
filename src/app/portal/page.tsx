import { HomeView } from "@/components/portal/home/HomeView";
import { Alert } from "@/components/portal/ui";
import { loadHome } from "@/lib/portal/home/load";

export const dynamic = "force-dynamic";

export default async function PortalHomePage() {
  const load = await loadHome();
  if (load.kind === "error") {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-10">
        <h1 className="mb-4 font-[family-name:var(--font-display)] text-3xl text-navy">Welcome back</h1>
        <Alert>We couldn&apos;t load your home page. Please refresh or try again later.</Alert>
      </main>
    );
  }
  return <HomeView data={load.data} />;
}
