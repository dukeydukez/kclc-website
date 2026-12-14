import { redirect } from "next/navigation";
import { SearchBox } from "@/components/portal/search/SearchBox";
import { SearchResults } from "@/components/portal/search/SearchResults";
import { Alert, pageClass } from "@/components/portal/ui";
import { normalizeQuery } from "@/lib/portal/forum/load";
import { searchPortal } from "@/lib/portal/search/load";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const SEARCH_ERROR = "We couldn’t search right now. Please try again.";

export default async function PortalSearchPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = one((await searchParams).q);
  const q = normalizeQuery(raw);
  const result = await searchPortal(raw);
  if (result.kind === "signed_out") {
    redirect(`/portal/sign-in?next=${encodeURIComponent(q ? `/portal/search?q=${encodeURIComponent(q)}` : "/portal/search")}`);
  }
  return (
    <div className={pageClass("4xl")}>
      <SearchBox defaultValue={q ?? raw.trim().slice(0, 100)} className="mb-6" />
      {result.kind === "ok" && q ? <SearchResults q={q} groups={result.groups} /> : null}
      {result.kind === "too_short" ? (
        <>
          <h1 className="mb-3 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Search the portal</h1>
          <p className="text-subtext">Type at least 2 characters.</p>
        </>
      ) : null}
      {result.kind === "error" ? (
        <>
          <h1 className="mb-3 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Search the portal</h1>
          <Alert>{SEARCH_ERROR}</Alert>
        </>
      ) : null}
    </div>
  );
}
