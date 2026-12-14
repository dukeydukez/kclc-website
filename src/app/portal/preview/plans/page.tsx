import { notFound } from "next/navigation";
import { previewDate } from "@/app/portal/preview/date";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { PlansScreen } from "@/components/portal/plans/PlanBoard";
import { previewBoard } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?as=lead | leadership (default leadership), &form=none hides the planning form button,
// ?state=error shows the load failure, ?date=YYYY-MM-DD pins the theme line's month.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PlansPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const as = params.as === "lead" ? "lead" : "leadership";
  const error = params.state === "error";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/plans">
      <PlansScreen
        board={error ? undefined : previewBoard({ as, form: params.form !== "none" })}
        error={error ? "We couldn’t load the plans. Please refresh or try again later." : undefined}
        preview
        themeDate={previewDate(params.date)}
      />
    </PortalShell>
  );
}
