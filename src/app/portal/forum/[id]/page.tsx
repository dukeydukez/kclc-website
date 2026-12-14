import { notFound, redirect } from "next/navigation";
import { ThreadView } from "@/components/portal/forum/ThreadView";
import { loadThread } from "@/lib/portal/forum/load";
import { Alert } from "@/components/portal/ui";

export const dynamic = "force-dynamic";

const BASE = "/portal/forum";
const LOAD_ERROR = "We couldn’t load this thread. Please refresh or try again later.";

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const load = await loadThread(id);
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`${BASE}/${id}`)}`);
  // A removed thread is hidden from staff, so it reads the same as one that doesn't exist.
  if (load.kind === "not_found") notFound();
  if (load.kind === "error") {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        <Alert>{LOAD_ERROR}</Alert>
      </div>
    );
  }
  return <ThreadView data={load.data} basePath={BASE} />;
}
