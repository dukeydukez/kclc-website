// GET /api/portal/view-as/file?source=library|forum&id=<uuid>&kind=view|download
//
// While a Super Admin views as someone, the file actions are POSTs and the
// proxy refuses them, so View and Download come here instead. It runs the
// same checks as the actions (fileLink), as the viewer, through the caller's
// own cookie client: RLS on files, folders, forum attachments and
// storage.objects (all on viewer_id()) decides what opens. Sensitive-folder
// files stay closed. Outside view-as it answers 404, so it never becomes a
// second way to fetch files. While viewing, a file that won't open sends the
// browser to /portal/files/not-opened, a portal page with the banner (and
// Exit) on it, rather than a bare error in a new tab. It writes nothing and logs nothing to the audit
// log; each open isn't logged, like the pages viewed.
import { NextResponse } from "next/server";
import { z } from "zod";
import { SENSITIVE_CLOSED } from "@/lib/portal/files/copy";
import { NO_PREVIEW, NOT_FOUND as FILE_MISSING, fileLink } from "@/lib/portal/files/link";
import { filesCaller, logFilesFailure } from "@/lib/portal/files/session";
import { type NotOpenedReason, notOpenedHref } from "@/lib/portal/view-as/file-refusal";
import { getPortalViewer } from "@/lib/portal/view-as/viewer";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const NOT_FOUND = "We couldn’t find that file.";

const querySchema = z.object({
  source: z.enum(["library", "forum"]),
  id: z.uuid(),
  kind: z.enum(["view", "download"]),
});

const refuse = (error: string, status: 404) => NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * The reason for one of fileLink's refusals, matched against its own constants.
 * A storage failure (checks.ts GENERIC) or anything unknown reads as "try again", never
 * as a missing file.
 */
function reasonFor(error: string): NotOpenedReason {
  if (error === SENSITIVE_CLOSED) return "sensitive";
  if (error === NO_PREVIEW) return "preview";
  if (error === FILE_MISSING) return "missing";
  return "unavailable";
}

/** While viewing: to the portal page that says why, as a GET (303). */
const notOpened = (request: Request, reason: NotOpenedReason) =>
  NextResponse.redirect(new URL(notOpenedHref(reason), request.url), { status: 303, headers: NO_STORE });

export async function GET(request: Request): Promise<NextResponse> {
  const viewer = await getPortalViewer();
  if (!viewer?.viewingAs) return refuse(NOT_FOUND, 404);

  const params = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({ source: params.get("source"), id: params.get("id"), kind: params.get("kind") });
  if (!parsed.success) return notOpened(request, "link");

  try {
    const caller = await filesCaller();
    if (!caller) return notOpened(request, "missing");
    const out = await fileLink(caller, parsed.data, { viewing: true });
    if (!out.ok) return notOpened(request, reasonFor(out.error));
    return NextResponse.redirect(out.url, { status: 302, headers: NO_STORE });
  } catch (err) {
    logFilesFailure("view-as file link", err);
    return notOpened(request, "unavailable");
  }
}
