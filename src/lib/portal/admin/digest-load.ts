import "server-only";
import { liveDigestDeps, weekRun } from "../digest/live";
import { type DigestPageModel, digestPageModel } from "../digest/preview";
import { digestWeek } from "../digest/week";
import { digestEnabled } from "../env";
import { isSuperAdmin, logFailure, requireAal2, requireAdmin } from "./guard";
import type { AdminLoad } from "./load";

/**
 * The admin digest page: this week's digest built from live data with the
 * service role, exactly as the cron would, after the super admin gate.
 * `asStaff` renders a staff member's view instead of the admin's own.
 */
export async function loadDigestPage(asStaff: boolean): Promise<AdminLoad<DigestPageModel>> {
  try {
    const session = await requireAdmin();
    if (!session) return { kind: "forbidden" };
    if (!(await isSuperAdmin(session))) return { kind: "forbidden", superAdmin: false, superOnly: true };
    const [aal2, me] = await Promise.all([
      requireAal2(session),
      session.supabase.from("profiles").select("full_name").eq("id", session.uid).maybeSingle(),
    ]);
    if (me.error) {
      logFailure("digest page load", me.error);
      return { kind: "error", superAdmin: true };
    }
    const deps = liveDigestDeps();
    const week = digestWeek(new Date());
    const [data, people, run] = await Promise.all([deps.loadData(week), deps.recipients(), weekRun(week.weekStart)]);
    return {
      kind: "ok",
      superAdmin: true,
      data: digestPageModel({
        data,
        people,
        viewerName: me.data?.full_name ?? "",
        asStaff,
        enabled: digestEnabled(),
        onlyTo: deps.onlyTo ?? null,
        aal2,
        run,
        siteUrl: deps.siteUrl,
      }),
    };
  } catch (err) {
    logFailure("digest page load", err);
    return { kind: "error" };
  }
}
