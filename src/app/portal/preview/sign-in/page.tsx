import { notFound } from "next/navigation";
import { SignInCard } from "@/components/portal/auth/SignInCard";
import { previewDate } from "@/app/portal/preview/date";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// The live sign-in page, plus ?date=2027-03-15 to render the theme line as of that day.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SignInPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  return <SignInCard params={params} themeDate={previewDate(params.date)} />;
}
