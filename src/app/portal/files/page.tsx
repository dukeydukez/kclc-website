import { redirect } from "next/navigation";
import { LibraryScreen } from "@/components/portal/files/LibraryScreen";
import { loadLibrary } from "@/lib/portal/files/load";
import { parseQuery } from "@/lib/portal/files/view";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/files";
const LOAD_ERROR = "We couldn’t load the file library. Please refresh or try again later.";

export default async function FilesPage({ searchParams }: { searchParams: SearchParams }) {
  const query = parseQuery((await searchParams).q);
  const library = await loadLibrary(query);
  if (library.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(BASE)}`);
  return (
    <LibraryScreen
      basePath={BASE}
      data={library.kind === "ok" ? library.data : undefined}
      error={library.kind === "ok" ? undefined : LOAD_ERROR}
    />
  );
}
