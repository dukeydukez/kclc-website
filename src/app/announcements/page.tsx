import type { Metadata } from "next";
import AnnouncementsHeader from "@/components/announcements/AnnouncementsHeader";
import AnnouncementRequestForm from "@/components/announcements/AnnouncementRequestForm";

export const metadata: Metadata = {
  title: "Submit an Announcement | Kingsway Community Life Centre",
  description:
    "Send your ministry’s Sunday announcement to the Kingsway media team. Requests are due by Wednesday at 11:59 PM for that Sunday.",
};

const tips = [
  { label: "Lead with why", body: "One real story beats a list of details. Tell us why it matters to people." },
  { label: "Give one next step", body: "Register, sign up, or see someone after service. Just one." },
  { label: "Aim for 45 seconds", body: "About 110 words read aloud. Short lands better than long." },
] as const;

export default function AnnouncementsPage() {
  return (
    <>
      <AnnouncementsHeader />

      <section className="bg-offwhite py-14 lg:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-burgundy">What makes an announcement land</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {tips.map((tip) => (
              <li key={tip.label} className="border-l-2 border-gold pl-4">
                <p className="font-semibold text-navy">{tip.label}</p>
                <p className="mt-1 text-pretty text-sm leading-relaxed text-subtext">{tip.body}</p>
              </li>
            ))}
          </ul>

          <div className="mt-10">
            <AnnouncementRequestForm />
          </div>
        </div>
      </section>
    </>
  );
}
