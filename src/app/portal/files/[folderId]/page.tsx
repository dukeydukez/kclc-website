import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FolderScreen } from "@/components/portal/files/FolderScreen";
import { SensitiveUnlock } from "@/components/portal/files/SensitiveUnlock";
import { loadFolder, readFolderForMetadata } from "@/lib/portal/files/load";

export const dynamic = "force-dynamic";

const BASE = "/portal/files";
const LOAD_ERROR = "We couldn’t load this folder. Please refresh or try again later.";
const SUFFIX = "Staff Portal | Kingsway Community Life Centre";
const LOCKED_TITLE = "Locked folder";

type Params = { params: Promise<{ folderId: string }> };

/**
 * The tab title from a cached read that never records an open. A sensitive
 * folder's name never reaches the title; a miss keeps the portal's title.
 */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { folderId } = await params;
  const folder = await readFolderForMetadata(folderId);
  if (!folder) return {};
  return { title: `${folder.sensitive ? LOCKED_TITLE : folder.name} | ${SUFFIX}` };
}

export default async function FolderPage({ params }: Params) {
  const { folderId } = await params;
  const folder = await loadFolder(folderId);
  if (folder.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`${BASE}/${folderId}`)}`);
  // A folder the person can't see is indistinguishable from one that doesn't exist.
  if (folder.kind === "not_found") notFound();
  // Only this screen unlocks: the person's own two-step code, checked on the server.
  if (folder.kind === "locked") return <SensitiveUnlock basePath={BASE} folder={folder.folder} hasFactor={folder.hasFactor} />;
  return (
    <FolderScreen
      basePath={BASE}
      data={folder.kind === "ok" ? folder.data : undefined}
      error={folder.kind === "ok" ? undefined : LOAD_ERROR}
    />
  );
}
