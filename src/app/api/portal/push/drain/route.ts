import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/portal/cron-auth";
import { logPortalFailure } from "@/lib/portal/log";
import { CRON_DRAIN_BUDGET_MS, drainPushOutbox } from "@/lib/portal/push/drain";
import { createPortalAdminClient } from "@/lib/portal/supabase/admin";

// The per-minute alert sweep, called by Vercel Cron (vercel.json) with
// `Authorization: Bearer <CRON_SECRET>`. A cheap "anything due?" check comes
// first; the drain then claims, sends and finishes. Returns counts only, never
// row or device details. Node runtime: web-push needs node:crypto and https.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  try {
    const { data, error } = await createPortalAdminClient().schema("portal").rpc("push_due");
    if (error) throw error;
    // Nothing due: stop here whatever the switch says (preflight ruling on the spec).
    if (data !== true) return NextResponse.json({ due: false }, { headers: NO_STORE });
  } catch (err) {
    logPortalFailure("push due", err);
    // 500 so the Vercel cron log shows a failed run; the next minute retries.
    return NextResponse.json({ status: "failed" }, { status: 500, headers: NO_STORE });
  }

  // With the switch off the drain skips due rows and sends nothing.
  const counts = await drainPushOutbox({ now: new Date(), budgetMs: CRON_DRAIN_BUDGET_MS });
  return NextResponse.json(counts, { headers: NO_STORE });
}

function methodNotAllowed(): Response {
  return NextResponse.json({ error: "method_not_allowed" }, { status: 405, headers: { ...NO_STORE, Allow: "GET" } });
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
