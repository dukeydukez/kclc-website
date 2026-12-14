import { notFound } from "next/navigation";
import { previewDate } from "@/app/portal/preview/date";
import { ForumScreen } from "@/components/portal/forum/ForumScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { forumShell } from "@/app/portal/preview/viewer";
import { categoryBySlug } from "@/lib/portal/forum/categories";
import { previewList } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?category=<slug>, ?state=empty | error, ?as=admin (shows removed threads),
// ?date=YYYY-MM-DD pins the theme line's month.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/preview/forum";

export default async function ForumPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const category = typeof params.category === "string" ? categoryBySlug(params.category) : null;
  const admin = params.as === "admin";
  const error = params.state === "error";
  return (
    <PortalShell {...forumShell(admin)} currentPath="/portal/forum">
      <ForumScreen
        basePath={BASE}
        data={error ? undefined : previewList(category, { admin, empty: params.state === "empty" })}
        error={error ? "We couldn’t load the forum. Please refresh or try again later." : undefined}
        threadHref={() => `${BASE}/thread${admin ? "?as=admin" : ""}`}
        themeDate={previewDate(params.date)}
      />
    </PortalShell>
  );
}
