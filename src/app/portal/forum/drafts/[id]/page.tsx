import { notFound } from "next/navigation";
import { WordDraftReview } from "@/components/portal/forum/WordDraftReview";
import { loadWordDraft } from "@/lib/portal/word-drafts/load";

export const dynamic = "force-dynamic";

// Only an admin at aal2 may see a draft. Everyone else, signed out included,
// gets the same 404 as a draft that doesn't exist.
export default async function WordDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const draft = await loadWordDraft(id);
  if (!draft) notFound();
  return <WordDraftReview draft={draft} />;
}
