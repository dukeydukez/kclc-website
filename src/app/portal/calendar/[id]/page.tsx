import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { EventDetailView } from "@/components/portal/calendar/EventDetailView";
import { Alert } from "@/components/portal/ui";
import { loadDetail } from "@/lib/portal/calendar/load";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export default async function EventPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const load = await loadDetail(id, new Date());
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`/portal/calendar/${id}`)}`);
  if (load.kind === "not_found" || load.kind === "forbidden") notFound();
  if (load.kind === "error") {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert>We couldn’t load this event. Please refresh or try again later.</Alert>
      </main>
    );
  }
  return <EventDetailView detail={load.data} editHref={`/portal/calendar/${id}/edit`} />;
}
