import { notFound, redirect } from "next/navigation";
import { MinistryScreen } from "@/components/portal/updates/MinistryScreen";
import { loadMinistry } from "@/lib/portal/updates/load";

export const dynamic = "force-dynamic";

const LOAD_ERROR = "We couldn’t load this ministry. Please refresh or try again later.";

export default async function MinistryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ministry = await loadMinistry(slug, new Date());
  if (ministry.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`/portal/ministries/${slug}`)}`);
  // Unknown and not-visible ministries look the same.
  if (ministry.kind === "not_found") notFound();
  return (
    <MinistryScreen
      updatesPath="/portal/updates"
      filesPath="/portal/files"
      data={ministry.kind === "ok" ? ministry.data : undefined}
      error={ministry.kind === "ok" ? undefined : LOAD_ERROR}
    />
  );
}
