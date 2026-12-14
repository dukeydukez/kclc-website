import { redirect } from "next/navigation";
import { SearchHeader } from "@/components/portal/search/SearchHeader";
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
  const defaultValue = q ?? raw.trim().slice(0, 100);
  const heading = result.kind === "ok" && q ? `Results for “${q}”` : "Search the portal";
  return (
    <div className={pageClass("4xl")}>
      <SearchHeader heading={heading} defaultValue={defaultValue} />
      {result.kind === "ok" && q ? <SearchResults q={q} groups={result.groups} /> : null}
      {result.kind === "too_short" ? <p className="text-subtext">Type at least 2 characters.</p> : null}
      {result.kind === "error" ? <Alert>{SEARCH_ERROR}</Alert> : null}
    </div>
  );
}
