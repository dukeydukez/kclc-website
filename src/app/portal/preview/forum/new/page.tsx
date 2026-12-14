import { notFound } from "next/navigation";
import { NewThreadScreen } from "@/components/portal/forum/ThreadForm";
import { PortalShell } from "@/components/portal/PortalShell";
import { forumShell } from "@/app/portal/preview/viewer";
import { categoryBySlug } from "@/lib/portal/forum/categories";

// Dev-only fixture screen. Production 404s. ?category=<slug>, ?state=error, ?as=admin (admin nav).
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ERROR = {
  error: "Check the highlighted fields.",
  errors: { title: "Use at least 3 characters.", body: "Write something to start the thread." },
};

export default async function NewThreadPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const admin = params.as === "admin";
  const category = (typeof params.category === "string" && categoryBySlug(params.category)) || "general";
  return (
    <PortalShell {...forumShell(admin)} currentPath="/portal/forum">
      <NewThreadScreen
        key={`${category}-${String(params.state)}`}
        basePath="/portal/preview/forum"
        category={category}
        preview={params.state === "error" ? ERROR : {}}
      />
    </PortalShell>
  );
}
