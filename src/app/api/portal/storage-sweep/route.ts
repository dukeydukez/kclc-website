import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/portal/cron-auth";
import { logPortalFailure } from "@/lib/portal/log";
import { createPortalAdminClient } from "@/lib/portal/supabase/admin";

// The hourly storage sweep, called by Vercel Cron (vercel.json) with
// `Authorization: Bearer <CRON_SECRET>`. Hosted Supabase blocks SQL deletes on
// storage.objects, so the database only lists orphans
// (portal.forum_orphan_paths, portal.avatar_orphan_paths) and this route
// removes them through the Storage API. GET only, never cached, default Node
// runtime (service-role Supabase).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
/** The most paths one Storage API remove call takes. */
const REMOVE_CHUNK = 1000;

/** Lists one bucket's orphans and removes them; returns how many. Throws on any error. */
async function sweep(listing: "forum_orphan_paths" | "avatar_orphan_paths", bucket: string): Promise<number> {
  const client = createPortalAdminClient();
  const { data, error } = await client.schema("portal").rpc(listing);
  if (error) throw error;
  const paths = data ?? [];
  for (let start = 0; start < paths.length; start += REMOVE_CHUNK) {
    const { error: removeError } = await client.storage.from(bucket).remove(paths.slice(start, start + REMOVE_CHUNK));
    if (removeError) throw removeError;
  }
  return paths.length;
}

export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  try {
    const forum = await sweep("forum_orphan_paths", "portal-files");
    const avatars = await sweep("avatar_orphan_paths", "portal-avatars");
    return NextResponse.json({ forum, avatars }, { headers: NO_STORE });
  } catch (err) {
    // 500 so the Vercel cron log shows a failed run; the next hourly run retries.
    logPortalFailure("storage sweep", err);
    return NextResponse.json({ status: "failed" }, { status: 500, headers: NO_STORE });
  }
}
