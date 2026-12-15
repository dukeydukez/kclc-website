import { notFound } from "next/navigation";
import { WordDraftReview } from "@/components/portal/forum/WordDraftReview";
import { PortalShell } from "@/components/portal/PortalShell";
import { forumShell } from "@/app/portal/preview/viewer";
import { DRAFT_STATES, previewWordDraft } from "./fixtures";

// Dev-only fixture screen for The Word This Week review page. Production 404s.
// ?state=waiting (default, no flags) | flags | posted | skipped. Only an admin
// reviews drafts, so the shell is the admin's. Post and Skip are live buttons:
// press Skip to see the inline question, never Yes or Post.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function WordDraftPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = DRAFT_STATES.find((s) => s === params.state) ?? "waiting";
  // Only an admin at two-step sign-in ever sees a draft, so there is no staff view.
  const admin = true;
  return (
    <PortalShell {...forumShell(admin)} currentPath="/portal/forum">
      <WordDraftReview key={state} draft={previewWordDraft(state)} />
    </PortalShell>
  );
}
