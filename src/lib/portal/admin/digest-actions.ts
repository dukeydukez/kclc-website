"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { liveDigestDeps } from "../digest/live";
import { runWeeklyDigest, type DigestRunOutcome } from "../digest/run";
import { alertDigestProblem, problemFor } from "../digest/schedule";
import { digestWeek } from "../digest/week";
import { sendPortalEmail } from "../email/send";
import { digestAlertEmail, digestEnabled } from "../env";
import { createPortalAdminClient } from "../supabase/admin";
import { GENERIC, NEEDS_AAL2, NOT_ADMIN, logFailure, requireAal2, requireAdmin } from "./guard";

const DIGEST_OFF = "The digest is switched off.";
const STALE_WEEK = "A new week has started since this page loaded. Refresh the page and try again.";
const ALREADY_SENT = "This week’s digest has already gone out.";
const RUN_FAILED = "The digest couldn’t be sent. Try again in 30 minutes; the week stays reserved until then.";

const inputSchema = z.object({ weekStart: z.iso.date() });

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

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
  return { ok: true, message: `This week’s digest went to ${people(outcome.sent)}.${failed}` };
}

/** One audit row with the outcome's counts, written with the service role (audit_log has no insert for `authenticated`). */
async function audit(uid: string, week: string, outcome: DigestRunOutcome): Promise<void> {
  const counts = outcome.status === "sent" ? outcome : { sent: 0, failed: 0, skipped: 0 };
  try {
    const { error } = await createPortalAdminClient()
      .from("audit_log")
      .insert({
        actor_id: uid,
        action: "digest.manual_send",
        target_type: "digest",
        target_id: null,
        detail: {
          week,
          status: outcome.status,
          sent: counts.sent,
          failed: counts.failed,
          skipped: counts.skipped,
          test: outcome.status === "sent" && outcome.test === true,
        },
      });
    if (error) logFailure("audit digest.manual_send", error);
  } catch (err) {
    logFailure("audit digest.manual_send", err);
  }
}

/**
 * Sends this week's digest now, for a missed Monday. Admin with aal2 only, and
 * only while the digest is switched on. It skips the 7 AM clock but not the
 * weekly claim, so it can never send a second digest for the same week.
 */
export async function sendDigestNow(input: unknown): Promise<ActionResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: GENERIC };

  const session = await requireAdmin();
  if (!session) return { ok: false, error: NOT_ADMIN };
  if (!(await requireAal2(session))) return { ok: false, error: NEEDS_AAL2 };
  if (!digestEnabled()) return { ok: false, error: DIGEST_OFF };

  const now = new Date();
  const week = digestWeek(now).weekStart;
  if (parsed.data.weekStart !== week) return { ok: false, error: STALE_WEEK };

  const deps = liveDigestDeps();
  const outcome = await runWeeklyDigest(now, deps, { force: true });
  await alertDigestProblem(problemFor(outcome), week, { alertTo: digestAlertEmail(), sendAlert: sendPortalEmail, siteUrl: deps.siteUrl });
  await audit(session.uid, week, outcome);
  revalidatePath("/portal/admin/digest");
  return result(outcome, deps.onlyTo ?? null);
}
