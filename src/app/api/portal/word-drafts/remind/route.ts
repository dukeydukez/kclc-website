import { NextResponse } from "next/server";
import { z } from "zod";
import { isCronAuthorized } from "@/lib/portal/cron-auth";
import { sendPortalEmail } from "@/lib/portal/email/send";
import { portalEnv, wordDraftReviewerEmail } from "@/lib/portal/env";
import { logPortalFailure, logPortalNotice } from "@/lib/portal/log";
import { createPortalAdminClient } from "@/lib/portal/supabase/admin";
import { wordDraftReminderEmail } from "@/lib/portal/word-drafts/email";
import { isReminderTime } from "@/lib/portal/word-drafts/schedule";

// The Tuesday "Still waiting" reminder, called by Vercel Cron (vercel.json)
// with `Authorization: Bearer <CRON_SECRET>`. GET only, never cached, on the
// default Node runtime (service-role Supabase and Resend).
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const flagList = z.array(z.string()).catch([]);
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) return reply({ error: "unauthorized" }, 401);
  if (!isReminderTime(new Date())) return reply({ skipped: true });

  const to = wordDraftReviewerEmail();
  if (!to) {
    logPortalNotice("word draft reminder skipped: WORD_DRAFT_REVIEWER_EMAIL is not set");
    return reply({ sent: 0, reason: "no reviewer" });
  }

  try {
    const db = createPortalAdminClient();
    const waiting = await db.from("word_drafts").select("id").eq("status", "draft").is("reminded_at", null);
    if (waiting.error) throw waiting.error;

    const siteUrl = portalEnv().siteUrl;
    let sent = 0;
    let claimFailed = false;
    for (const { id } of waiting.data ?? []) {
      // Claim first: only the run whose update returns the row may send, so overlapping runs never double-send.
      const claimed = await db
        .from("word_drafts")
        .update({ reminded_at: new Date().toISOString() })
        .eq("id", id)
        .eq("status", "draft")
        .is("reminded_at", null)
        .select("id, title, summary, flags, preacher, service_date");
      if (claimed.error) {
        logPortalFailure("word draft reminder claim", claimed.error);
        claimFailed = true;
        continue;
      }
      const draft = claimed.data?.[0];
      if (!draft) continue;
      try {
        const ok = await sendPortalEmail({
          to,
          ...wordDraftReminderEmail(
            { id: draft.id, title: draft.title, summary: draft.summary ?? "", flags: flagList.parse(draft.flags), preacher: draft.preacher ?? "", serviceDate: draft.service_date },
            siteUrl,
          ),
          idempotencyKey: `word-draft-remind-${draft.id}`,
        });
        if (ok) sent += 1;
        else logPortalFailure("word draft reminder", { code: "send_failed" });
      } catch (err) {
        // reminded_at stays set: no retry, and the draft is still in the Forum's "Drafts waiting" link.
        logPortalFailure("word draft reminder", err);
      }
    }
    if (claimFailed) return reply({ error: "failed", sent }, 500);
    return reply({ sent });
  } catch (err) {
    logPortalFailure("word draft reminder", err);
    return reply({ error: "failed" }, 500);
  }
}
