import { notFound } from "next/navigation";
import type { UploadState } from "@/components/portal/FileUpload";
import { FolderScreen } from "@/components/portal/files/FolderScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { previewFolder } from "../fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=uploading | error | empty, ?as=leadership (church-wide, no delete).
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const UPLOADS: Record<string, UploadState> = {
  uploading: { status: "uploading", fileName: "Consecration month sermon series artwork.png" },
  error: { status: "error", fileName: "welcome-page.html", message: "Web pages, SVG images, scripts and programs can’t be uploaded." },
};

export default async function FolderPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = typeof params.state === "string" ? params.state : "";
  const viewer = params.as === "leadership" ? "leadership" : "admin";
  return (
    <PortalShell isAdmin={viewer === "admin"} plans currentPath="/portal/files">
      <FolderScreen
        key={state}
        basePath="/portal/preview/files"
        data={previewFolder(viewer, state === "empty")}
        uploadPreview={UPLOADS[state]}
      />
    </PortalShell>
  );
}
