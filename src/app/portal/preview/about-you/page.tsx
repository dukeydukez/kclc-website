import { notFound } from "next/navigation";
import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { AboutYouForm } from "@/components/portal/birthdays/AboutYouForm";
import { previewDate } from "@/app/portal/preview/date";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?date=2027-03-15 renders the theme line as of that day. ?state=no shows
// "I'd rather not share" chosen; ?state=yes shows a shared birthday with its
// year. The form runs in preview mode: Save calls no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const EMPTY = { preferredName: null, month: null, day: null, year: null, answered: false };
const NOT_SHARING = { preferredName: "Keisha", month: null, day: null, year: null, answered: true };
const SHARING = { preferredName: "Keisha", month: 3, day: 4, year: 1988, answered: true };

export default async function AboutYouPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { date, state } = await searchParams;
  const initial = state === "no" ? NOT_SHARING : state === "yes" ? SHARING : EMPTY;
  return (
    <AuthCard
      title="About you"
      intro="So we can greet you the way the church does, and remember your day. You can change your answers any time on My account."
      footer={<SignOutButton preview />}
      themeDate={previewDate(date)}
    >
      <AboutYouForm mode="gate" fullName={PREVIEW_VIEWER.fullName} initial={initial} next="/portal" preview />
    </AuthCard>
  );
}
