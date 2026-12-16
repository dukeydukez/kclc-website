import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/portal/cron-auth";
import { logPortalFailure } from "@/lib/portal/log";
import { ALERT_DRAIN_BUDGET_MS, drainSecurityAlerts } from "@/lib/portal/security-alerts/drain";
import { createPortalAdminClient } from "@/lib/portal/supabase/admin";

// The per-minute two-step change alert sweep, called by Vercel Cron
// (vercel.json) with `Authorization: Bearer <CRON_SECRET>`, the same check as
// /api/portal/push/drain. A cheap "anything due?" check comes first. Returns
// counts only, never names, emails or row details.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  try {
    const { data, error } = await createPortalAdminClient().schema("portal").rpc("security_alerts_due");
    if (error) throw error;
    if (data !== true) return NextResponse.json({ due: false }, { headers: NO_STORE });
  } catch (err) {
    logPortalFailure("security alerts due", err);
    // 500 so the Vercel cron log shows a failed run; the next minute retries.
    return NextResponse.json({ status: "failed" }, { status: 500, headers: NO_STORE });
  }

  const counts = await drainSecurityAlerts({ budgetMs: ALERT_DRAIN_BUDGET_MS });
  return NextResponse.json(counts, { headers: NO_STORE });
}

function methodNotAllowed(): Response {
  return NextResponse.json({ error: "method_not_allowed" }, { status: 405, headers: { ...NO_STORE, Allow: "GET" } });
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
