import { redirect } from "next/navigation";
import { MarkSeen } from "@/components/portal/seen/MarkSeen";
import { UpdatesScreen } from "@/components/portal/updates/UpdatesScreen";
import { loadFeed } from "@/lib/portal/updates/load";
import { parseChannel } from "@/lib/portal/updates/view";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/updates";
const LOAD_ERROR = "We couldn’t load updates. Please refresh or try again later.";

export default async function UpdatesPage({ searchParams }: { searchParams: SearchParams }) {
  const channel = parseChannel((await searchParams).ministry);
  const feed = await loadFeed(channel);
  if (feed.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(BASE)}`);
  return (
    <>
      {feed.kind === "ok" && <MarkSeen section="updates" />}
      <UpdatesScreen basePath={BASE} data={feed.kind === "ok" ? feed.data : undefined} error={feed.kind === "ok" ? undefined : LOAD_ERROR} />
    </>
  );
}
