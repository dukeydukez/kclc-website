"use server";

// Update writes, all made as the signed-in person so the posts RLS policies and
// the stamp_post trigger decide. The service role is used only inside
// announceChurchWide, after a church-wide insert has already succeeded.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf } from "../auth/schema";
import { canPostTo } from "../can-post";
import { announceChurchWide, announcementMessage } from "./announce";
import { type EditFields, type PostFields, editSchema, postSchema } from "./schema";
import { type UpdatesCaller, logUpdatesFailure, updatesCaller, viewerOf } from "./session";
import { canPinPost } from "./view";
import { nudgePushDrain } from "../push/nudge";

export type PostResult = { ok: true; id: string; message: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };
export type PinResult = { ok: true; message: string } | { ok: false; error: string };

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const GENERIC = "Something went wrong. Please try again.";
const FIX_FIELDS = "Check the highlighted fields.";
const NOT_FOUND = "We couldn’t find that update.";
const CANT_EDIT = "You can’t edit this update.";
const CANT_PIN = "Only the ministry’s lead or an admin can pin updates.";
const NO_CHURCH_WIDE = "Only leadership and admins post church-wide.";
const NO_MINISTRY = "Only this ministry’s lead or an admin can post here.";
const DAILY_LIMIT = "You’ve reached today’s limit for church-wide posts. Try again tomorrow.";

const postId = z.uuid();

const refusedChannel = (ministryId: string | null) => ({
  ok: false as const,
  error: FIX_FIELDS,
  fieldErrors: { ministryId: ministryId === null ? NO_CHURCH_WIDE : NO_MINISTRY },
});

function revalidateUpdates() {
  revalidatePath("/portal/updates", "layout");
  revalidatePath("/portal/ministries", "layout");
  revalidatePath("/portal");
}

async function authorName(caller: UpdatesCaller): Promise<string | null> {
  const { data, error } = await caller.supabase.from("profiles").select("full_name").eq("id", caller.uid).maybeSingle();
  if (error) logUpdatesFailure("author name read", error);
  return (data as { full_name?: string } | null)?.full_name || null;
}

/** Runs after the insert. Never throws and never fails the post. */
async function announce(caller: UpdatesCaller, post: { id: string; title: string; body: string }): Promise<string> {
  try {
    const outcome = await announceChurchWide({ ...post, authorName: await authorName(caller) });
    return announcementMessage(outcome);
  } catch (err) {
    logUpdatesFailure("announcement", err);
    return announcementMessage({ kind: "failed" });
  }
}

/** Posts an update. A row stored as church-wide emails opted-in people once the insert succeeds. */
export async function createPost(input: PostFields): Promise<PostResult> {
  const parsed = postSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;

  let caller: UpdatesCaller | null;
  let id: string;
  let churchWide: boolean;
  try {
    caller = await updatesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    if (!(await canPostTo(caller, v.ministryId))) return refusedChannel(v.ministryId);
    if (v.ministryId === null) {
      // Durable 3-per-24-hours limit per sender: a church-wide post emails everyone opted in.
      const slot = await caller.supabase.schema("portal").rpc("record_announcement");
      if (slot.error) throw slot.error;
      if (slot.data !== true) return { ok: false, error: DAILY_LIMIT };
    }

    const { data, error } = await caller.supabase
      .from("posts")
      .insert({ author_id: caller.uid, ministry_id: v.ministryId, title: v.title, body: v.body, priority: v.priority ?? null })
      .select("id, ministry_id")
      .single();
    if (error || !data) {
      if (error) logUpdatesFailure("post insert", error);
      return error?.code === "42501" ? refusedChannel(v.ministryId) : { ok: false, error: GENERIC };
    }
    id = data.id;
    // Announce on what the database stored, not on what the form asked for.
    churchWide = data.ministry_id === null;
  } catch (err) {
    logUpdatesFailure("post create", err);
    return { ok: false, error: GENERIC };
  }

  revalidateUpdates();
  // The post is saved: alert the people who follow it (the sweep is the backstop).
  nudgePushDrain();
  const message = churchWide ? await announce(caller, { id, title: v.title, body: v.body }) : "Posted.";
  return { ok: true, id, message };
}

/** Edits the words and tag. Marks the update edited. Never re-sends email. */
export async function editPost(input: EditFields): Promise<PostResult> {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  try {
    const caller = await updatesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    // stamp_post also sets edited_at when the words change; this covers a tag-only edit.
    const { data, error } = await caller.supabase
      .from("posts")
      .update({ title: v.title, body: v.body, priority: v.priority ?? null, edited_at: new Date().toISOString() })
      .eq("id", v.postId)
      .select("id");
    if (error) {
      logUpdatesFailure("post update", error);
      return { ok: false, error: error.code === "42501" ? CANT_EDIT : GENERIC };
    }
    if (!data || data.length === 0) return { ok: false, error: CANT_EDIT };
  } catch (err) {
    logUpdatesFailure("post edit", err);
    return { ok: false, error: GENERIC };
  }
  revalidateUpdates();
  return { ok: true, id: v.postId, message: "Saved." };
}

/** Pins or unpins. Leads of the post's ministry and admins only. */
export async function togglePin(id: string): Promise<PinResult> {
  if (!postId.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  let pinned: boolean;
  try {
    const caller = await updatesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const found = await caller.supabase.from("posts").select("id, ministry_id, pinned").eq("id", id).maybeSingle();
    if (found.error) throw found.error;
    const row = found.data as { id: string; ministry_id: string | null; pinned: boolean } | null;
    if (!row) return { ok: false, error: NOT_FOUND };
    const viewer = caller.admin ? { uid: caller.uid, admin: true, leadership: true, leadOf: new Set<string>() } : await viewerOf(caller);
    if (!canPinPost(viewer, row)) return { ok: false, error: CANT_PIN };

    pinned = !row.pinned;
    const { data, error } = await caller.supabase.from("posts").update({ pinned }).eq("id", id).select("id");
    // The pin trigger refuses with 42501: that's a "no", not a fault.
    if (error?.code === "42501") return { ok: false, error: CANT_PIN };
    if (error) throw error;
    if (!data || data.length === 0) return { ok: false, error: CANT_PIN };
  } catch (err) {
    logUpdatesFailure("post pin", err);
    return { ok: false, error: GENERIC };
  }
  revalidateUpdates();
  return { ok: true, message: pinned ? "Pinned." : "Unpinned." };
}
