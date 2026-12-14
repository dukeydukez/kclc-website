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

/** One bucket's sweep: its count, or null when it failed (logged). Never throws. */
async function sweepLogged(
  name: "forum" | "avatars",
  listing: "forum_orphan_paths" | "avatar_orphan_paths",
  bucket: string,
): Promise<number | null> {
  try {
    return await sweep(listing, bucket);
  } catch (err) {
    logPortalFailure(`storage sweep (${name})`, err);
    return null;
  }
}

export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  // Each bucket runs whatever happens to the other, so one failure can't strand the other's orphans.
  const forum = await sweepLogged("forum", "forum_orphan_paths", "portal-files");
  const avatars = await sweepLogged("avatars", "avatar_orphan_paths", "portal-avatars");
  if (forum === null || avatars === null) {
    // 500 so the Vercel cron log shows a failed run; the next hourly run retries.
    return NextResponse.json({ status: "failed", forum, avatars }, { status: 500, headers: NO_STORE });
  }
  return NextResponse.json({ forum, avatars }, { headers: NO_STORE });
}
