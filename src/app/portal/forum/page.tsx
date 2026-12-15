import { redirect } from "next/navigation";
import { MarkSeen } from "@/components/portal/seen/MarkSeen";
import { ForumScreen } from "@/components/portal/forum/ForumScreen";
import { forumListHref } from "@/components/portal/forum/CategoryTabs";
import { categoryBySlug } from "@/lib/portal/forum/categories";
import { loadForumList, normalizeQuery } from "@/lib/portal/forum/load";
import { wordDraftPath } from "@/lib/portal/word-drafts/email";
import { waitingWordDrafts } from "@/lib/portal/word-drafts/load";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/forum";
const LOAD_ERROR = "We couldn’t load the forum. Please refresh or try again later.";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function ForumPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  // An unknown category shows All; a bad page number becomes page 1 in the loader.
  const category = categoryBySlug(one(params.category));
  // Waiting drafts are zero for anyone but an admin at aal2, and never block the list.
  const [list, waiting] = await Promise.all([
    loadForumList({ category, page: Number(one(params.page) || "1"), q: one(params.q) }),
    waitingWordDrafts(),
  ]);
  if (list.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(forumListHref(BASE, category, 1, normalizeQuery(one(params.q))))}`);
  const draftsWaiting = waiting.count > 0 && waiting.latestId ? { count: waiting.count, href: wordDraftPath(waiting.latestId) } : undefined;
  return (
    <>
      {list.kind === "ok" && !list.data.q && <MarkSeen section="forum" />}
      <ForumScreen basePath={BASE} data={list.kind === "ok" ? list.data : undefined} error={list.kind === "ok" ? undefined : LOAD_ERROR} draftsWaiting={draftsWaiting} />
    </>
  );
}
