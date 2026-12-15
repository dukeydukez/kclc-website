import { notFound } from "next/navigation";
import { ThreadView } from "@/components/portal/forum/ThreadView";
import { PortalShell } from "@/components/portal/PortalShell";
import { forumShell } from "@/app/portal/preview/viewer";
import { POSTING_QUICKLY } from "@/lib/portal/forum/errors";
import { type ThreadState, previewThread } from "../fixtures";

// Dev-only fixture screen. Production 404s.
// ?state=locked | removed | limit | attachments | word, ?as=admin (removed is always admin).
// word is the posted Word This Week, as the thread it becomes.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const STATES: readonly ThreadState[] = ["locked", "removed", "limit", "attachments", "word"];

export default async function ThreadPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = STATES.find((s) => s === params.state) ?? "default";
  const admin = params.as === "admin" || state === "removed";
  const reply = state === "limit" ? { error: POSTING_QUICKLY } : {};
  return (
    <PortalShell {...forumShell(admin)} currentPath="/portal/forum">
      <ThreadView
        key={`${state}-${admin}`}
        data={previewThread(state, admin)}
        basePath="/portal/preview/forum"
        preview={{ reply }}
      />
    </PortalShell>
  );
}
