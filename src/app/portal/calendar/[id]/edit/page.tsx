import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { EventFormPage } from "@/components/portal/calendar/EventFormPage";
import { Alert } from "@/components/portal/ui";
import { loadForm } from "@/lib/portal/calendar/load";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export default async function EditEventPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const load = await loadForm(id);
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`/portal/calendar/${id}/edit`)}`);
  if (load.kind === "not_found" || load.kind === "forbidden") notFound();
  if (load.kind === "error") {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert>We couldn’t load this event. Please refresh or try again later.</Alert>
      </main>
    );
  }
  return <EventFormPage setup={load.data} />;
}
