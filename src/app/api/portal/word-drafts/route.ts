import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { sendPortalEmail } from "@/lib/portal/email/send";
import type { PortalEmail } from "@/lib/portal/email/templates";
import { portalEnv, wordDraftReviewerEmail } from "@/lib/portal/env";
import { logPortalFailure, logPortalNotice } from "@/lib/portal/log";
import { isWordDraftAuthorized } from "@/lib/portal/word-drafts/auth";
import { wordDraftEmail, wordDraftFailedEmail } from "@/lib/portal/word-drafts/email";
import { wordDraftInput, type WordDraftInput } from "@/lib/portal/word-drafts/schema";
import { findWaitingDraft, storeWordDraft } from "@/lib/portal/word-drafts/store";

// The Word This Week draft door. The Mac job POSTs a draft or a failure report
// with `Authorization: Bearer <WORD_DRAFT_SECRET>`. This route only creates or
// replaces a waiting draft; it never publishes. POST only, never cached, on the
// default Node runtime (service-role Supabase and Resend).
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const BODY_MAX_BYTES = 64 * 1024;

const reply = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });

/** The body as text, or null once it passes the cap. Counts bytes as they arrive, whatever content-length says. */
async function readCapped(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_MAX_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  // fatal: invalid UTF-8 throws (a 400) instead of turning into U+FFFD.
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}

/** Emails the reviewer. Never throws: a missing reviewer is a notice, a failed send is logged. */
async function notifyReviewer(build: (siteUrl: string) => PortalEmail, idempotencyKey: string): Promise<void> {
  const to = wordDraftReviewerEmail();
  if (!to) {
    logPortalNotice("word draft email skipped: WORD_DRAFT_REVIEWER_EMAIL is not set");
    return;
  }
  try {
    const sent = await sendPortalEmail({ to, ...build(portalEnv().siteUrl), idempotencyKey });
    if (!sent) logPortalFailure("word draft email", { code: "send_failed" });
  } catch (err) {
    logPortalFailure("word draft email", err);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isWordDraftAuthorized(request)) return reply({ error: "unauthorized" }, 401);

  let text: string | null;
  try {
    text = await readCapped(request);
  } catch {
    return reply({ error: "unreadable body" }, 400);
  }
  if (text === null) return reply({ error: "body too large" }, 400);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return reply({ error: "invalid json" }, 400);
  }
  const parsed = wordDraftInput.safeParse(json);
  if (!parsed.success) return reply({ error: "invalid draft" }, 400);
  const input: WordDraftInput = parsed.data;

  if (input.kind === "failed") {
    // A new reason for the same Sunday is news: it gets its own key, so its own email.
    const reasonHash = createHash("sha256").update(input.reason).digest("hex").slice(0, 12);
    // A draft may still be waiting for that Sunday; the email must not say nothing goes out.
    let waitingDraftId: string | null = null;
    try {
      waitingDraftId = await findWaitingDraft(input.serviceDate);
    } catch (err) {
      logPortalFailure("word draft lookup", err);
    }
    await notifyReviewer(
      (siteUrl) => wordDraftFailedEmail({ ...input, waitingDraftId }, siteUrl),
      `word-draft-failed-${input.serviceDate}-${reasonHash}`,
    );
    return reply({ status: "reported" }, 202);
  }

  let result: Awaited<ReturnType<typeof storeWordDraft>>;
  try {
    result = await storeWordDraft(input);
  } catch (err) {
    logPortalFailure("word draft store", err);
    return reply({ error: "failed" }, 500);
  }
  if ("decided" in result) return reply({ error: "already decided" }, 409);

  const { id, updatedAt, replaced } = result;
  // A retry of identical content: the reviewer already has this email.
  if ("unchanged" in result) return reply({ id }, 200);

  // The draft is safe either way; a missed email is caught by the Tuesday reminder.
  await notifyReviewer(
    (siteUrl) =>
      wordDraftEmail(
        { id, title: input.title, summary: input.summary, flags: input.flags, preacher: input.preacher, serviceDate: input.serviceDate },
        siteUrl,
      ),
    `word-draft-${id}-${updatedAt}`,
  );
  return reply({ id }, replaced ? 200 : 201);
}
