import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import AnnouncementRequestForm from "@/components/announcements/AnnouncementRequestForm";

export const metadata: Metadata = {
  title: "Submit an Announcement | Kingsway Community Life Centre",
  description:
    "Send your ministry's Sunday announcement to the Kingsway media team. Requests are due by Tuesday at 11:59 PM for that Sunday.",
};

const steps = [
  { label: "Send it by Tuesday", body: "Requests in by Tuesday at 11:59 PM can start that Sunday. Later ones start the Sunday after." },
  { label: "Keep it to a minute", body: "Every announcement is 60 seconds or less. 45 seconds is the sweet spot." },
  { label: "One next step", body: "Tell people the one thing to do. Register, sign up or see someone after service." },
] as const;

export default function AnnouncementsPage() {
  return (
    <>
      <PageHero
        title="Submit an Announcement"
        subtitle="Everything the media team needs, in one place, before Sunday."
        image="/community.jpg"
        imageAlt="Kingsway members gathered together"
      />

      <section className="bg-offwhite py-16 lg:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <ol className="grid gap-4 sm:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.label} className="rounded-xl bg-white p-5">
                <span className="font-display text-sm font-bold text-gold-dark">{i + 1}</span>
                <p className="mt-1 font-semibold text-navy">{step.label}</p>
                <p className="mt-1 text-sm leading-relaxed text-subtext">{step.body}</p>
              </li>
            ))}
          </ol>

          <div className="mt-10">
            <AnnouncementRequestForm />
          </div>
        </div>
      </section>
    </>
  );
}
