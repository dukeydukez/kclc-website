import { NewThreadScreen } from "@/components/portal/forum/ThreadForm";
import { categoryBySlug } from "@/lib/portal/forum/categories";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Access is decided in src/proxy.ts; createThread checks the caller again.
export default async function NewThreadPage({ searchParams }: { searchParams: SearchParams }) {
  const slug = (await searchParams).category;
  const category = (typeof slug === "string" && categoryBySlug(slug)) || "general";
  return <NewThreadScreen key={category} basePath="/portal/forum" category={category} />;
}
