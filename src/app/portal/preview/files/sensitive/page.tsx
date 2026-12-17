import { notFound } from "next/navigation";
import { FolderScreen } from "@/components/portal/files/FolderScreen";
import { SensitiveUnlock } from "@/components/portal/files/SensitiveUnlock";
import { PortalShell } from "@/components/portal/PortalShell";
import { SENSITIVE_COPY, pauseEnds } from "@/lib/portal/files/sensitive";
import type { UnlockResult } from "@/lib/portal/files/unlock";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { previewSensitiveCard, previewSensitiveFolder } from "../fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=locked (default) | wrong | paused | too_new | no_factor | unlocked | expired | record_full | missing.
// record_full shows the folder open with the record-full notice beside Lock now; missing shows the error line a failed View or Download leaves under the first file.
// Nothing here calls the server: the unlock form and Lock now are inert.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/preview/files";
const RESULTS: Record<string, UnlockResult> = {
  wrong: { ok: false, reason: "wrong_code", message: SENSITIVE_COPY.wrongCode },
  paused: { ok: false, reason: "paused", message: SENSITIVE_COPY.paused(pauseEnds(new Date())) },
  too_new: { ok: false, reason: "factor_too_new", message: SENSITIVE_COPY.factorTooNew },
};

/** The error line FileActions shows after a failed click. Missing file is NOT_FOUND in src/lib/portal/files/actions.ts. */
const FILE_ERRORS: Record<string, string> = {
  missing: "We couldn’t find that file.",
};
/** Record full is not about one file: it shows beside Lock now in the banner. */
const BANNER_NOTICES: Record<string, string> = { record_full: SENSITIVE_COPY.recordFull };

/** Unlocked: 15 minutes from the request. Expired: already past, so the banner flips on load. */
function previewLockAt(expired: boolean): string {
  return new Date(Date.now() + (expired ? -60_000 : 15 * 60_000)).toISOString();
}

export default async function SensitiveFolderPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = typeof params.state === "string" ? params.state : "locked";
  const open = state === "unlocked" || state === "expired" || state in FILE_ERRORS || state in BANNER_NOTICES;
  const lockAt = previewLockAt(state === "expired");
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/files">
      {open ? (
        <FolderScreen key={state} basePath={BASE} data={previewSensitiveFolder(lockAt)} preview fileErrorPreview={FILE_ERRORS[state]} bannerNoticePreview={BANNER_NOTICES[state]} />
      ) : (
        <SensitiveUnlock
          key={state}
          basePath={BASE}
          folder={previewSensitiveCard()}
          hasFactor={state !== "no_factor"}
          preview={RESULTS[state] ?? null}
        />
      )}
    </PortalShell>
  );
}
