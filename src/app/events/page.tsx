import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import EventsList from "@/components/events/EventsList";
import { loadPublicEvents } from "@/lib/events/public";

// Static, regenerated at most every 15 minutes, plus on demand when a public
// event changes (revalidatePath("/events") in the calendar actions). Must stay
// a literal. Nothing in this render reads cookies, headers or searchParams.
export const revalidate = 900;

// No robots key: the page is indexable.
export const metadata: Metadata = {
  title: "Events | Kingsway Community Life Centre",
  description:
    "What’s coming up at Kingsway Community Life Centre in North York: services, gatherings and community events over the next three months.",
};

export default async function EventsPage() {
  const events = await loadPublicEvents();
  return (
    <>
      <PageHero
        title="Events"
        subtitle="What’s coming up at Kingsway."
        image="/community.jpg"
        imageAlt="A speaker addresses the congregation at a Kingsway gathering"
        imagePosition="center 25%"
      />
      <section className="bg-offwhite py-20 lg:py-28">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <EventsList items={events} />
        </div>
      </section>
    </>
  );
}
