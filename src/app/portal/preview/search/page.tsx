import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { SearchBox } from "@/components/portal/search/SearchBox";
import { SearchResults } from "@/components/portal/search/SearchResults";
import { Alert, pageClass } from "@/components/portal/ui";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { PREVIEW_QUERY, SEARCH_NOW, previewGroups } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=results (default) | none | short | error. ?q= changes the query shown.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SearchPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = params.state === "none" || params.state === "short" || params.state === "error" ? params.state : "results";
  const q = typeof params.q === "string" && params.q.trim() ? params.q.trim().slice(0, 100) : state === "none" ? "zebra crossing" : PREVIEW_QUERY;
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/search">
      <div className={pageClass("4xl")}>
        <SearchBox defaultValue={state === "short" ? "a" : q} className="mb-6" />
        {state === "results" || state === "none" ? <SearchResults q={q} groups={previewGroups(state)} now={SEARCH_NOW} /> : null}
        {state === "short" ? (
          <>
            <h1 className="mb-3 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Search the portal</h1>
            <p className="text-subtext">Type at least 2 characters.</p>
          </>
        ) : null}
        {state === "error" ? (
          <>
            <h1 className="mb-3 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Search the portal</h1>
            <Alert>We couldn’t search right now. Please try again.</Alert>
          </>
        ) : null}
      </div>
    </PortalShell>
  );
}
