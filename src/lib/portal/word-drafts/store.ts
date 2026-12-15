import "server-only";
import { isDeepStrictEqual } from "node:util";
import { createPortalAdminClient } from "../supabase/admin";
import type { WordDraftInput } from "./schema";

export type DraftInput = Extract<WordDraftInput, { kind: "draft" }>;
/** `unchanged`: a waiting draft already held exactly this content, so nothing was written. */
export type StoreResult = { id: string; updatedAt: string; replaced: boolean; unchanged?: true } | { decided: true };

type Client = ReturnType<typeof createPortalAdminClient>;
type DbError = { code?: string } | null;

const UNIQUE_VIOLATION = "23505";
const ALREADY_DECIDED = "55000";
const DECIDED = { decided: true } as const;

function content(input: DraftInput) {
  return {
    title: input.title,
    body: input.body,
    summary: input.summary,
    flags: input.flags,
    video_url: input.videoUrl,
    preacher: input.preacher,
  };
}

/**
 * Stores the week's draft, or replaces it while it is still waiting. A posted
 * or skipped draft is never touched ({ decided: true }), and nothing is ever
 * deleted. Unexpected database errors throw.
 */
/** The id of the draft still waiting for this Sunday, or null. Errors throw. */
export async function findWaitingDraft(serviceDate: string): Promise<string | null> {
  const found = await createPortalAdminClient()
    .from("word_drafts")
    .select("id")
    .eq("service_date", serviceDate)
    .eq("status", "draft")
    .maybeSingle();
  if (found.error) throw found.error;
  return found.data?.id ?? null;
}

export async function storeWordDraft(input: DraftInput): Promise<StoreResult> {
  return store(createPortalAdminClient(), input, true);
}

async function store(db: Client, input: DraftInput, mayRetry: boolean): Promise<StoreResult> {
  const found = await db
    .from("word_drafts")
    .select("id, status, updated_at, title, body, summary, flags, video_url, preacher")
    .eq("service_date", input.serviceDate)
    .maybeSingle();
  if (found.error) throw found.error;

  if (found.data) {
    if (found.data.status !== "draft") return DECIDED;
    const { id, updated_at, title, body, summary, flags, video_url, preacher } = found.data;
    // A retry of the same payload: no write, so no new updated_at and no second email.
    if (isDeepStrictEqual({ title, body, summary, flags, video_url, preacher }, content(input))) {
      return { id, updatedAt: updated_at, replaced: true, unchanged: true };
    }
    // Guarded on status so a draft decided since the read stays untouched.
    // The database stamps updated_at (stamp_word_draft); read it back from the row.
    const updated = await db
      .from("word_drafts")
      .update(content(input))
      .eq("id", id)
      .eq("status", "draft")
      .select("id, updated_at");
    if ((updated.error as DbError)?.code === ALREADY_DECIDED) return DECIDED;
    if (updated.error) throw updated.error;
    const row = updated.data?.[0];
    if (!row) return DECIDED;
    return { id: row.id, updatedAt: row.updated_at, replaced: true };
  }

  const inserted = await db
    .from("word_drafts")
    .insert({ service_date: input.serviceDate, ...content(input) })
    .select("id, updated_at")
    .single();
  if (inserted.error) {
    // Another writer stored this Sunday first: follow whatever it left, once.
    if (mayRetry && (inserted.error as DbError)?.code === UNIQUE_VIOLATION) return store(db, input, false);
    throw inserted.error;
  }
  return { id: inserted.data.id, updatedAt: inserted.data.updated_at, replaced: false };
}
