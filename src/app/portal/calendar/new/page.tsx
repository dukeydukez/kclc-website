import { redirect } from "next/navigation";
import { EventFormPage } from "@/components/portal/calendar/EventFormPage";
import { Alert } from "@/components/portal/ui";
import { loadForm } from "@/lib/portal/calendar/load";

export const dynamic = "force-dynamic";

export default async function NewEventPage() {
  const load = await loadForm(null);
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent("/portal/calendar/new")}`);
  if (load.kind !== "ok") {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert>We couldn’t load the event form. Please refresh or try again later.</Alert>
      </main>
    );
  }
  if (load.data.ministries.length === 0 && !load.data.allowChurchWide) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Alert>You can propose events once you’re added to a ministry. Ask your ministry lead or the church office.</Alert>
      </main>
    );
  }
  return <EventFormPage setup={load.data} />;
}
