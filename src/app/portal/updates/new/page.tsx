import { redirect } from "next/navigation";
import { PostFormScreen } from "@/components/portal/updates/PostFormScreen";
import { loadPostForm } from "@/lib/portal/updates/load";
import { parseChannel } from "@/lib/portal/updates/view";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/updates";
const LOAD_ERROR = "We couldn’t load the form. Please refresh or try again later.";

export default async function NewUpdatePage({ searchParams }: { searchParams: SearchParams }) {
  const preselect = parseChannel((await searchParams).ministry);
  const form = await loadPostForm(null, preselect);
  if (form.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`${BASE}/new`)}`);
  return (
    <PostFormScreen basePath={BASE} data={form.kind === "ok" ? form.data : undefined} error={form.kind === "ok" ? undefined : LOAD_ERROR} />
  );
}
