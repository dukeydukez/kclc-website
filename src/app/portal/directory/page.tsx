import { redirect } from "next/navigation";
import { DirectoryScreen } from "@/components/portal/directory/DirectoryScreen";
import { Alert } from "@/components/portal/ui";
import { loadDirectory } from "@/lib/portal/directory/load";

export const dynamic = "force-dynamic";

const LOAD_ERROR = "We couldn’t load the directory. Please refresh or try again later.";

export default async function DirectoryPage() {
  const result = await loadDirectory();
  if (result.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent("/portal/directory")}`);
  if (result.kind === "error") {
    return (
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        <h1 className="mb-6 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Directory</h1>
        <Alert>{LOAD_ERROR}</Alert>
      </main>
    );
  }
  return <DirectoryScreen data={result.data} />;
}
