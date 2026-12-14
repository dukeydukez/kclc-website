import { notFound, redirect } from "next/navigation";
import { FolderScreen } from "@/components/portal/files/FolderScreen";
import { loadFolder } from "@/lib/portal/files/load";

export const dynamic = "force-dynamic";

const BASE = "/portal/files";
const LOAD_ERROR = "We couldn’t load this folder. Please refresh or try again later.";

export default async function FolderPage({ params }: { params: Promise<{ folderId: string }> }) {
  const { folderId } = await params;
  const folder = await loadFolder(folderId);
  if (folder.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`${BASE}/${folderId}`)}`);
  // A folder the person can't see is indistinguishable from one that doesn't exist.
  if (folder.kind === "not_found") notFound();
  return (
    <FolderScreen
      basePath={BASE}
      data={folder.kind === "ok" ? folder.data : undefined}
      error={folder.kind === "ok" ? undefined : LOAD_ERROR}
    />
  );
}
