"use server";

// Profile picture actions. The browser crops and encodes; these sign the
// upload, then save through portal.set_own_avatar or portal.admin_set_avatar
// (which audits). Every storage call runs as the caller's own session, so the
// storage policies decide: the picture a profile uses can't be deleted, which
// is why the replaced one is removed only after the setter has saved.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type AdminSession, NEEDS_AAL2, NOT_ADMIN, type PortalClient, requireAal2, requireAdmin } from "../admin/guard";
import { profileIdSchema } from "../admin/schema";
import { filesCaller } from "../files/session";
import { type BeginResult, countAndSign } from "../files/upload";
import { logPortalFailure, logPortalNotice } from "../log";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { AVATAR_COPY } from "./copy";
import { AVATAR_BUCKET, type AvatarExt, avatarObjectPath, isAvatarPathFor } from "./paths";

export type AvatarResult = { ok: true } | { ok: false; error: string };

const extSchema = z.enum(["webp", "jpg"]);
const pathSchema = z.string().max(200);

type Session = { supabase: PortalClient; uid: string };
type Setter = { error: { code?: string } | null; data: string | null };

const fail = (error: string) => ({ ok: false as const, error });

/** Best effort, as the caller. A refusal or error is logged; the hourly sweep catches the leftover. */
async function removeObject(session: Session, path: string, what: string): Promise<void> {
  try {
    const removed = await session.supabase.storage.from(AVATAR_BUCKET).remove([path]);
    if (removed.error || !removed.data || removed.data.length === 0) {
      logPortalNotice(`avatars: ${what} kept as an orphan (${removed.error ? "error" : "policy"})`);
    }
  } catch (err) {
    logPortalFailure(`avatars ${what} removal`, err);
  }
}

/**
 * After a setter ran: on failure, clean up the new upload (if any) and map the
 * code; on success, remove the picture it replaced unless it's the same one.
 */
async function settle(session: Session, out: Setter, path: string | null, failed: string): Promise<AvatarResult> {
  if (out.error) {
    if (out.error.code !== "22023" && out.error.code !== "42501") logPortalFailure("avatars save", out.error);
    if (path) await removeObject(session, path, "failed upload");
    // 42501 covers both a missing right and an unmet two-step gate.
    return fail(out.error.code === "42501" ? AVATAR_COPY.notAllowed : failed);
  }
  const old = out.data;
  if (old && old !== path) await removeObject(session, old, "replaced picture");
  revalidatePath("/portal", "layout");
  return { ok: true };
}

/** The approved caller as a plain session, or null. */
async function ownSession(): Promise<Session | null> {
  const caller = await filesCaller();
  return caller ? { supabase: caller.supabase, uid: caller.uid } : null;
}

/** An admin at aal2 acting on a valid profile id, or the refusal. */
async function adminSession(profileId: string): Promise<{ session: AdminSession; id: string } | { error: string }> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return { error: readOnly.error };
  const id = profileIdSchema.safeParse(profileId);
  if (!id.success) return { error: AVATAR_COPY.notSaved };
  const session = await requireAdmin();
  if (!session) return { error: NOT_ADMIN };
  if (!(await requireAal2(session))) return { error: NEEDS_AAL2 };
  return { session, id: id.data };
}

export async function beginOwnAvatarUpload(ext: AvatarExt): Promise<BeginResult> {
  const parsed = extSchema.safeParse(ext);
  if (!parsed.success) return fail(AVATAR_COPY.notStarted);
  try {
    const session = await ownSession();
    if (!session) return fail(AVATAR_COPY.notAllowed);
    return await countAndSign(session, avatarObjectPath(session.uid, parsed.data), AVATAR_COPY.notStarted, AVATAR_BUCKET);
  } catch (err) {
    logPortalFailure("avatars begin", err);
    return fail(AVATAR_COPY.notStarted);
  }
}

export async function saveOwnAvatar(path: string): Promise<AvatarResult> {
  const parsed = pathSchema.safeParse(path);
  if (!parsed.success) return fail(AVATAR_COPY.notSaved);
  // Set once the path is checked, so a thrown setter call still cleans up the upload.
  let uploaded: Session | null = null;
  try {
    const session = await ownSession();
    if (!session) return fail(AVATAR_COPY.notAllowed);
    if (!isAvatarPathFor(session.uid, parsed.data)) return fail(AVATAR_COPY.notSaved);
    uploaded = session;
    const out = await session.supabase.schema("portal").rpc("set_own_avatar", { p_path: parsed.data });
    return await settle(session, out, parsed.data, AVATAR_COPY.notSaved);
  } catch (err) {
    logPortalFailure("avatars save", err);
    if (uploaded) await removeObject(uploaded, parsed.data, "failed upload");
    return fail(AVATAR_COPY.notSaved);
  }
}

export async function removeOwnAvatar(): Promise<AvatarResult> {
  try {
    const session = await ownSession();
    if (!session) return fail(AVATAR_COPY.notAllowed);
    const out = await session.supabase.schema("portal").rpc("set_own_avatar", { p_path: null });
    return await settle(session, out, null, AVATAR_COPY.notRemoved);
  } catch (err) {
    logPortalFailure("avatars remove", err);
    return fail(AVATAR_COPY.notRemoved);
  }
}

export async function beginAdminAvatarUpload(profileId: string, ext: AvatarExt): Promise<BeginResult> {
  const parsed = extSchema.safeParse(ext);
  if (!parsed.success) return fail(AVATAR_COPY.notStarted);
  try {
    const gate = await adminSession(profileId);
    if ("error" in gate) return fail(gate.error);
    return await countAndSign(gate.session, avatarObjectPath(gate.id, parsed.data), AVATAR_COPY.notStarted, AVATAR_BUCKET);
  } catch (err) {
    logPortalFailure("avatars admin begin", err);
    return fail(AVATAR_COPY.notStarted);
  }
}

export async function saveAdminAvatar(profileId: string, path: string): Promise<AvatarResult> {
  const parsed = pathSchema.safeParse(path);
  if (!parsed.success) return fail(AVATAR_COPY.notSaved);
  let uploaded: Session | null = null;
  try {
    const gate = await adminSession(profileId);
    if ("error" in gate) return fail(gate.error);
    if (!isAvatarPathFor(gate.id, parsed.data)) return fail(AVATAR_COPY.notSaved);
    uploaded = gate.session;
    // admin_set_avatar audits the change itself.
    const out = await gate.session.supabase.schema("portal").rpc("admin_set_avatar", { p_profile: gate.id, p_path: parsed.data });
    return await settle(gate.session, out, parsed.data, AVATAR_COPY.notSaved);
  } catch (err) {
    logPortalFailure("avatars admin save", err);
    if (uploaded) await removeObject(uploaded, parsed.data, "failed upload");
    return fail(AVATAR_COPY.notSaved);
  }
}

export async function removeAdminAvatar(profileId: string): Promise<AvatarResult> {
  try {
    const gate = await adminSession(profileId);
    if ("error" in gate) return fail(gate.error === AVATAR_COPY.notSaved ? AVATAR_COPY.notRemoved : gate.error);
    const out = await gate.session.supabase.schema("portal").rpc("admin_set_avatar", { p_profile: gate.id, p_path: null });
    return await settle(gate.session, out, null, AVATAR_COPY.notRemoved);
  } catch (err) {
    logPortalFailure("avatars admin remove", err);
    return fail(AVATAR_COPY.notRemoved);
  }
}
