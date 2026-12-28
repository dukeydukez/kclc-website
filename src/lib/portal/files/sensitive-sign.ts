import "server-only";

// The one place the file library signs a link to a file in a sensitive folder
// (security review M2). A member's own JWT can't sign or read sensitive objects
// at all: if it could, it could ask Storage for a link that lasts a year. So
// downloadUrl and viewUrl, after recording the view or download (which needs a
// live unlock), come here:
//   1. portal.has_file_ticket(path) as the caller: that record row exists, by
//      them, in their current unlock, no older than 2 minutes.
//   2. Only then, the service role signs a 60-second link. Nothing else.
// The caller passes the path from the files row it read under RLS, never from
// the browser. actions.ts is the only importer (a guard test pins it).
import { createPortalAdminClient } from "../supabase/admin";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { GENERIC } from "./checks";
import { SENSITIVE_COPY } from "./sensitive";
import { BUCKET, type FilesCaller, logFilesFailure } from "./session";
import type { DownloadResult } from "./upload";

const SENSITIVE_LINK_SECONDS = 60;

/** Whether the caller holds a fresh view or download ticket for this path. Throws on a read error. */
async function hasTicket(caller: FilesCaller, path: string): Promise<boolean> {
  const { data, error } = await caller.supabase.schema("portal").rpc("has_file_ticket", { path });
  if (error) throw error;
  return data === true;
}

/**
 * A 60-second link to a sensitive file, after the caller's ticket check.
 * `downloadName` makes it a download named after the file; null shows it in
 * the browser. No ticket: the locked-again copy. Any error: the generic copy.
 */
export async function signSensitiveLink(
  caller: FilesCaller,
  path: string,
  downloadName: string | null,
): Promise<DownloadResult> {
  try {
    // The service role signs past RLS, so viewing as someone refuses before the ticket check.
    const readOnly = readOnlyRefusal(await getPortalViewer());
    if (readOnly) return { ok: false, error: readOnly.error };
    if (!(await hasTicket(caller, path))) return { ok: false, error: SENSITIVE_COPY.lockedAgain };
    const options = downloadName === null ? undefined : { download: downloadName.trim() || true };
    const signed = await createPortalAdminClient()
      .storage.from(BUCKET)
      .createSignedUrl(path, SENSITIVE_LINK_SECONDS, options);
    if (signed.error || !signed.data) {
      logFilesFailure("sign sensitive link", signed.error ?? { code: "no_data" });
      return { ok: false, error: GENERIC };
    }
    return { ok: true, url: signed.data.signedUrl };
  } catch (err) {
    logFilesFailure("sign sensitive link", err);
    return { ok: false, error: GENERIC };
  }
}
