import { notFound } from "next/navigation";
import { FileNotOpened } from "@/components/portal/view-as/FileNotOpened";
import { NOT_OPENED_COPY, parseNotOpenedReason } from "@/lib/portal/view-as/file-refusal";
import { getPortalViewer } from "@/lib/portal/view-as/viewer";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Where the view-as file route sends a file that won't open. Only while viewing
// as someone; anyone else gets the portal's not-found page.
export default async function FileNotOpenedPage({ searchParams }: { searchParams: SearchParams }) {
  if (!(await getPortalViewer())?.viewingAs) notFound();
  const reason = parseNotOpenedReason((await searchParams).why);
  return <FileNotOpened message={NOT_OPENED_COPY[reason]} />;
}
