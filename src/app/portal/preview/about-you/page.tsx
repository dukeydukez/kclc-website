import { notFound } from "next/navigation";
import { AuthCard } from "@/components/portal/AuthCard";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { AboutYouForm } from "@/components/portal/birthdays/AboutYouForm";
import { previewDate } from "@/app/portal/preview/date";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?date=2027-03-15 renders the theme line as of that day. The form runs in
// preview mode: Save calls no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const INITIAL = { preferredName: null, month: null, day: null, year: null, answered: false };

export default async function AboutYouPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { date } = await searchParams;
  return (
    <AuthCard
      title="About you"
      intro="Two quick questions, asked once. You can change your answers any time on My account."
      footer={<SignOutButton preview />}
      themeDate={previewDate(date)}
    >
      <AboutYouForm mode="gate" fullName={PREVIEW_VIEWER.fullName} initial={INITIAL} next="/portal" preview />
    </AuthCard>
  );
}
