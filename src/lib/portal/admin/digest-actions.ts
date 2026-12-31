"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { liveDigestDeps } from "../digest/live";
import { peopleCount } from "../digest/preview";
import { runWeeklyDigest, type DigestRunOutcome } from "../digest/run";
import { alertDigestProblem, problemFor } from "../digest/schedule";
import { digestWeek } from "../digest/week";
import { sendPortalEmail } from "../email/send";
import { digestAlertEmail, digestEnabled } from "../env";
import { type AdminSession, GENERIC, NEEDS_AAL2, NOT_SUPER_ADMIN, logAdminEvent, requireAal2, requireSuperAdmin } from "./guard";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";

const DIGEST_OFF = "The digest is switched off.";
const STALE_WEEK = "A new week has started since this page loaded. Refresh the page and try again.";
const ALREADY_SENT = "This week’s digest has already gone out.";
const RUN_FAILED = "The digest couldn’t be sent. Wait 30 minutes and try again.";

const inputSchema = z.object({ weekStart: z.iso.date() });

function result(outcome: DigestRunOutcome, onlyTo: string | null): ActionResult {
  if (outcome.status === "already-sent") return { ok: false, error: ALREADY_SENT };
  if (outcome.status === "disabled") return { ok: false, error: DIGEST_OFF };
  if (outcome.status !== "sent") return { ok: false, error: RUN_FAILED };
  const failed = outcome.failed > 0 ? ` ${outcome.failed} couldn’t be sent.` : "";
  if (outcome.test) {
    if (outcome.sent === 0 && outcome.failed === 0) return { ok: true, message: `Test mode: this week is empty for ${onlyTo}, so nothing went.` };
    return { ok: true, message: `Test mode: the digest went only to ${onlyTo}.${failed}` };
  }
  if (outcome.sent === 0 && outcome.failed === 0) return { ok: true, message: "Nobody had anything new this week, so no emails went." };
  return { ok: true, message: `This week’s digest went to ${peopleCount(outcome.sent)}.${failed}` };
}

/** One digest.manual_send row with the outcome's counts, written through the service role (logAdminEvent). */
async function audit(session: AdminSession, week: string, outcome: DigestRunOutcome): Promise<void> {
  const counts = outcome.status === "sent" ? outcome : { sent: 0, failed: 0, skipped: 0 };
  await logAdminEvent(session, "digest.manual_send", "digest", null, {
    week,
    status: outcome.status,
    sent: counts.sent,
    failed: counts.failed,
    skipped: counts.skipped,
    test: outcome.status === "sent" && outcome.test === true,
  });
}

/**
 * Sends this week's digest now, for a missed Monday. Super admin with aal2 only, and
 * only while the digest is switched on. It skips the 7 AM clock but not the
 * weekly claim, so it can never send a second digest for the same week.
 */
export async function sendDigestNow(input: unknown): Promise<ActionResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: GENERIC };

  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const session = await requireSuperAdmin();
  if (!session) return { ok: false, error: NOT_SUPER_ADMIN };
  if (!(await requireAal2(session))) return { ok: false, error: NEEDS_AAL2 };
  if (!digestEnabled()) return { ok: false, error: DIGEST_OFF };

  const now = new Date();
  const week = digestWeek(now).weekStart;
  if (parsed.data.weekStart !== week) return { ok: false, error: STALE_WEEK };

  const deps = liveDigestDeps();
  const outcome = await runWeeklyDigest(now, deps, { force: true });
  await alertDigestProblem(problemFor(outcome), week, { alertTo: digestAlertEmail(), sendAlert: sendPortalEmail, siteUrl: deps.siteUrl });
  await audit(session, week, outcome);
  revalidatePath("/portal/admin/digest");
  return result(outcome, deps.onlyTo ?? null);
}
