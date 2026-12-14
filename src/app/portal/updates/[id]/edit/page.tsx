import { notFound, redirect } from "next/navigation";
import { PostFormScreen } from "@/components/portal/updates/PostFormScreen";
import { loadPostForm } from "@/lib/portal/updates/load";

export const dynamic = "force-dynamic";

const BASE = "/portal/updates";
const LOAD_ERROR = "We couldn’t load this update. Please refresh or try again later.";

export default async function EditUpdatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const form = await loadPostForm(id);
  if (form.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`${BASE}/${id}/edit`)}`);
  // An update the person can't edit is indistinguishable from one that doesn't exist.
  if (form.kind === "not_found") notFound();
  return (
    <PostFormScreen basePath={BASE} data={form.kind === "ok" ? form.data : undefined} error={form.kind === "ok" ? undefined : LOAD_ERROR} />
  );
}
