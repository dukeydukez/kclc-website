import { notFound } from "next/navigation";
import { PendingCard } from "@/components/portal/auth/PendingCard";
import { previewDate } from "@/app/portal/preview/date";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?date=2027-03-15 renders the theme line as of that day.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PendingPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { date } = await searchParams;
  return <PendingCard themeDate={previewDate(date)} />;
}
