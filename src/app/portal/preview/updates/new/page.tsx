import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { PostFormScreen } from "@/components/portal/updates/PostFormScreen";
import { previewEditForm, previewForm } from "../fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen. Production 404s. ?state=error | done | edit | none.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ERROR = {
  error: "Check the highlighted fields.",
  errors: { title: "Use at least 3 characters.", body: "Write the update." },
};
const DONE = { done: { id: "00000000-0000-4000-8000-000000000601", message: "Posted. Email sent to 42 people." } };

export default async function NewUpdatePreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const state = (await searchParams).state;
  // The preview never calls the server: an empty preview object keeps the form inert.
  const preview = state === "error" ? ERROR : state === "done" ? DONE : {};
  const data = state === "edit" ? previewEditForm() : state === "none" ? { ...previewForm(), channels: [] } : previewForm();
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/updates">
      <PostFormScreen
        key={String(state)}
        basePath="/portal/preview/updates"
        data={data}
        preview={preview}
      />
    </PortalShell>
  );
}
