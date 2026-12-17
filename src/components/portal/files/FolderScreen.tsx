import Link from "next/link";
import type { FolderData } from "@/lib/portal/files/load";
import { FileUpload, type UploadState } from "../FileUpload";
import { Alert, Badge, Card, EmptyState, pageClass } from "../ui";
import { FileList } from "./FileList";
import { UnlockedBanner } from "./UnlockedBanner";

const BACK =
  "inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = {
  basePath: string;
  data?: FolderData;
  error?: string;
  /** Dev preview only. */
  uploadPreview?: UploadState;
  /** Dev preview only: the unlocked banner never calls the server or refreshes. */
  preview?: boolean;
  /** Dev preview only: an error line on the first file's buttons (record full, missing file). */
  fileErrorPreview?: string;
};

/** One folder: its files, and the upload form for people who may add to it. */
export function FolderScreen({ basePath, data, error, uploadPreview, preview, fileErrorPreview }: Props) {
  return (
    <div className={pageClass()}>
      <Link href={basePath} className={BACK}>
        <span aria-hidden="true">←</span> All folders
      </Link>
      {error ? (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      {data?.lockAt ? (
        // An unlocked sensitive folder: everything below goes at lockAt.
        <UnlockedBanner lockAt={data.lockAt} preview={preview}>
          <FolderBody data={data} uploadPreview={uploadPreview} fileErrorPreview={fileErrorPreview} />
        </UnlockedBanner>
      ) : data ? (
        <FolderBody data={data} uploadPreview={uploadPreview} fileErrorPreview={fileErrorPreview} />
      ) : null}
    </div>
  );
}

function FolderBody({ data, uploadPreview, fileErrorPreview }: { data: FolderData; uploadPreview?: UploadState; fileErrorPreview?: string }) {
  const { folder, files } = data;
  const count = files.length === 1 ? "1 file" : `${files.length} files`;
  return (
    <>
      <header className="mb-6 mt-3">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">{folder.owner}</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy [overflow-wrap:anywhere] sm:text-4xl">
          {folder.name}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-subtext">
          <Badge tone={folder.access === "All staff" ? "neutral" : "burgundy"}>{folder.access}</Badge>
          <span>{count}</span>
        </div>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card id="files-heading" title="Files">
          {files.length > 0 ? (
            <FileList
              files={files}
              canDelete={data.canDelete}
              deleteNote={data.deleteNote}
              folderId={folder.sensitive ? folder.id : undefined}
              previewError={fileErrorPreview}
            />
          ) : (
            <EmptyState title="Nothing in this folder yet.">
              {data.canUpload ? "Upload the first file with the form." : "Files appear here once someone uploads them."}
            </EmptyState>
          )}
        </Card>
        <Card id="upload-heading" title="Add a file" className="lg:sticky lg:top-6">
          {data.canUpload ? (
            <FileUpload folderId={folder.id} folderName={folder.name} preview={uploadPreview} />
          ) : (
            <p className="text-sm text-subtext">
              {folder.churchWide
                ? "Leadership, admins and ministry leads add files to church-wide folders. Ask one of them to upload it for you."
                : "Members of this ministry add files here."}
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
