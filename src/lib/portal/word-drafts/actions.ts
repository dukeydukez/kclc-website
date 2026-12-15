"use server";

// Deciding The Word This Week draft, as the signed-in admin at aal2 through the
// session client. The RPCs (20261221000100_portal_word_drafts.sql) check the
// role and the limits again; the checks here keep bad input away from them and
// keep database text off the page.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fieldErrorsOf } from "../auth/schema";
import { GENERIC } from "../calendar/errors";
import type { ForumResult } from "../forum/actions";
import { NOT_ALLOWED } from "../forum/errors";
import { BODY_MAX, TITLE_MAX, TITLE_MIN, threadSchema } from "../forum/schema";
import { type ForumCaller, forumCaller } from "../forum/session";
import { logPortalFailure } from "../log";
import { wordDraftPath } from "./email";

export type SkipResult = { ok: boolean; error?: string };

const FORUM = "/portal/forum";
const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const FIX_FIELDS = "Check the highlighted fields.";
const NOT_FOUND = "We couldn’t find that draft.";
const ALREADY_DECIDED = "This week’s draft has already been posted or skipped.";
const TITLE_LIMIT = `Use ${TITLE_MIN} to ${TITLE_MAX} characters.`;
const BODY_LIMIT = `Write between 1 and ${BODY_MAX.toLocaleString("en-US")} characters.`;

const draftId = z.uuid();
const editSchema = threadSchema.pick({ title: true, body: true });

type Failure = { ok: false; error: string; fieldErrors?: Record<string, string> };
type DbError = { code?: unknown; message?: unknown };

function mapDraftError(err: DbError): Failure {
  const code = typeof err.code === "string" ? err.code : "";
  const message = typeof err.message === "string" ? err.message : "";
  if (code === "55000") return { ok: false, error: ALREADY_DECIDED };
  if (code === "P0002") return { ok: false, error: NOT_FOUND };
  if (code === "42501") return { ok: false, error: NOT_ALLOWED };
  if (code === "23514") {
    const field: Record<string, string> = message.startsWith("title") ? { title: TITLE_LIMIT } : { body: BODY_LIMIT };
    return { ok: false, error: FIX_FIELDS, fieldErrors: field };
  }
  return { ok: false, error: GENERIC };
}

/** The caller when they may decide drafts, or the refusal. */
async function reviewer(): Promise<ForumCaller | Failure> {
  const caller = await forumCaller();
  if (!caller) return { ok: false, error: SIGNED_OUT };
  if (!caller.admin || !caller.aal2) return { ok: false, error: NOT_ALLOWED };
  return caller;
}

function revalidateForum() {
  revalidatePath(FORUM, "layout");
}

/** Posts the edited draft to General and opens the new thread (by redirect, so success never returns). */
export async function publishWordDraft(id: string, input: { title: string; body: string }): Promise<ForumResult> {
  if (!draftId.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  let threadId: string;
  try {
    const caller = await reviewer();
    if ("ok" in caller) return caller;
    const { data, error } = await caller.supabase.rpc("publish_word_draft", {
      draft_id: id,
      new_title: parsed.data.title,
      new_body: parsed.data.body,
    });
    if (error) {
      logPortalFailure("word draft publish", error);
      return mapDraftError(error);
    }
    if (!draftId.safeParse(data).success) {
      logPortalFailure("word draft publish", { code: "no_thread" });
      return { ok: false, error: GENERIC };
    }
    threadId = data;
  } catch (err) {
    logPortalFailure("word draft publish", err);
    return { ok: false, error: GENERIC };
  }
  revalidateForum();
  // redirect() throws and never returns, so success never resolves: the caller
  // only ever receives the refusals above. ForumResult stays the return type for those.
  redirect(`${FORUM}/${threadId}`);
}

/** Skips this week. The page stays open and shows Skipped. */
export async function skipWordDraft(id: string): Promise<SkipResult> {
  if (!draftId.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  try {
    const caller = await reviewer();
    if ("ok" in caller) return caller;
    const { error } = await caller.supabase.rpc("skip_word_draft", { draft_id: id });
    if (error) {
      logPortalFailure("word draft skip", error);
      const { ok, error: message } = mapDraftError(error);
      return { ok, error: message };
    }
  } catch (err) {
    logPortalFailure("word draft skip", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(wordDraftPath(id));
  revalidateForum();
  return { ok: true };
}
