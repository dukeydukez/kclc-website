import { redirect } from "next/navigation";
import { DirectoryScreen } from "@/components/portal/directory/DirectoryScreen";
import { Alert, pageClass } from "@/components/portal/ui";
import { loadDirectory } from "@/lib/portal/directory/load";
import { directoryPath } from "@/lib/portal/directory/path";

export const dynamic = "force-dynamic";

const LOAD_ERROR = "We couldn’t load the directory. Please refresh or try again later.";

export default async function DirectoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { online } = await searchParams;
  const result = await loadDirectory();
  if (result.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(directoryPath(online))}`);
  if (result.kind === "error") {
    return (
      <div className={pageClass()}>
        <h1 className="mb-6 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Directory</h1>
        <Alert>{LOAD_ERROR}</Alert>
      </div>
    );
  }
  return <DirectoryScreen data={result.data} initialOnlineOnly={online === "1"} />;
}
