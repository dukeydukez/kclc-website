// GET /api/portal/view-as/file?source=library|forum&id=<uuid>&kind=view|download
//
// While a Super Admin views as someone, the file actions are POSTs and the
// proxy refuses them, so View and Download come here instead. It runs the
// same checks as the actions (fileLink), as the viewer, through the caller's
// own cookie client: RLS on files, folders, forum attachments and
// storage.objects (all on viewer_id()) decides what opens. Sensitive-folder
// files stay closed. Outside view-as it answers 404, so it never becomes a
// second way to fetch files. It writes nothing and logs nothing to the audit
// log; each open isn't logged, like the pages viewed.
import { NextResponse } from "next/server";
import { z } from "zod";
import { fileLink } from "@/lib/portal/files/link";
import { filesCaller, logFilesFailure } from "@/lib/portal/files/session";
import { getPortalViewer } from "@/lib/portal/view-as/viewer";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const NOT_FOUND = "We couldn’t find that file.";
const BAD_REQUEST = "That link isn’t right. Go back and try again.";
const UNAVAILABLE = "We couldn’t open that file. Please try again.";

const querySchema = z.object({
  source: z.enum(["library", "forum"]),
  id: z.uuid(),
  kind: z.enum(["view", "download"]),
});

const refuse = (error: string, status: 400 | 404) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function GET(request: Request): Promise<NextResponse> {
  const viewer = await getPortalViewer();
  if (!viewer?.viewingAs) return refuse(NOT_FOUND, 404);

  const params = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({ source: params.get("source"), id: params.get("id"), kind: params.get("kind") });
  if (!parsed.success) return refuse(BAD_REQUEST, 400);

  try {
    const caller = await filesCaller();
    if (!caller) return refuse(NOT_FOUND, 404);
    const out = await fileLink(caller, parsed.data, { viewing: true });
    if (!out.ok) return refuse(out.error, 404);
    return NextResponse.redirect(out.url, { status: 302, headers: NO_STORE });
  } catch (err) {
    logFilesFailure("view-as file link", err);
    return refuse(UNAVAILABLE, 404);
  }
}
