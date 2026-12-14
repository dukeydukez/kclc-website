import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/portal/cron-auth";
import { liveScheduleDeps } from "@/lib/portal/digest/live";
import { runDigestSchedule } from "@/lib/portal/digest/schedule";
import { logPortalFailure } from "@/lib/portal/log";

// The weekly digest, called by Vercel Cron (vercel.json) with
// `Authorization: Bearer <CRON_SECRET>`. GET only, never cached. The default
// Node runtime is required (service-role Supabase and Resend), so there is no
// `runtime` export. If cacheComponents is ever turned on, `dynamic` becomes an
// error and this route must move to the `use cache` model.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  try {
    const outcome = await runDigestSchedule(new Date(), liveScheduleDeps());
    // 500 only so the Vercel cron log shows a failed run; Vercel never retries a cron.
    return NextResponse.json({ status: outcome.status }, { status: outcome.status === "failed" ? 500 : 200, headers: NO_STORE });
  } catch (err) {
    // liveScheduleDeps reads only the environment and runDigestSchedule never throws; this is the last guard.
    logPortalFailure("digest route", err);
    return NextResponse.json({ status: "failed" }, { status: 500, headers: NO_STORE });
  }
}
