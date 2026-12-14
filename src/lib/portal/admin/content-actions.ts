"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { ActionResult } from "../auth/schema";
import type { Json } from "../database.types";
import { createPortalAdminClient } from "../supabase/admin";
import { type AdminSession, GENERIC, NEEDS_AAL2, NOT_ADMIN, logFailure, requireAal2, requireAdmin } from "./guard";
import {
  folderSchema,
  folderUpdateSchema,
  keyDateSchema,
  keyDateUpdateSchema,
  memberSchema,
  ministrySchema,
  ministryUpdateSchema,
  profileIdSchema,
} from "./schema";

type DbError = { code?: string } | null;

/** An audit row for a change to text the public /events page shows. */
type PublicCopyAudit = { action: "ministry.rename" | "ministry.archive"; targetId: string; detail: Record<string, Json> };

type Outcome = { error: DbError; count?: number | null; audit?: PublicCopyAudit | null };

const fail = (error: string): ActionResult => ({ ok: false, error });

/**
 * One audit row, written with the service role after the guards, as the
 * digest's manual send does: audit_log has no insert for `authenticated`, and
 * portal.log_admin_action only takes profile actions. A failure is logged and
 * doesn't undo the change.
 */
async function auditPublicCopy(uid: string, entry: PublicCopyAudit): Promise<void> {
  try {
    const { error } = await createPortalAdminClient()
      .from("audit_log")
      .insert({ actor_id: uid, action: entry.action, target_type: "ministry", target_id: entry.targetId, detail: entry.detail });
    if (error) logFailure(`audit ${entry.action}`, error);
  } catch (err) {
    logFailure(`audit ${entry.action}`, err);
  }
}

/**
 * Validate, gate, run, then map the database outcome to plain copy.
 * `publicCopy` marks a change to names the public /events page shows: it also
 * needs aal2, writes the work's audit row and refreshes /events.
 */
async function run<S extends z.ZodType>(
  schema: S,
  input: unknown,
  where: string,
  work: (session: AdminSession, data: z.output<S>) => PromiseLike<Outcome>,
  copy: { ok: string; duplicate?: string; inUse?: string },
  publicCopy = false,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? GENERIC);
  const session = await requireAdmin();
  if (!session) return fail(NOT_ADMIN);
  if (publicCopy && !(await requireAal2(session))) return fail(NEEDS_AAL2);
  try {
    const { error, count, audit } = await work(session, parsed.data);
    if (error?.code === "23505" && copy.duplicate) return fail(copy.duplicate);
    if (error?.code === "23503" && copy.inUse) return fail(copy.inUse);
    if (error) {
      logFailure(where, error);
      return fail(GENERIC);
    }
    if (count === 0) return fail("That item no longer exists. Refresh the page.");
    if (audit) await auditPublicCopy(session.uid, audit);
  } catch (err) {
    logFailure(where, err);
    return fail(GENERIC);
  }
  if (publicCopy) revalidatePath("/events");
  revalidatePath("/portal/admin", "layout");
  return { ok: true, message: copy.ok };
}

const DUP_MINISTRY = "A ministry with that short name already exists.";

export async function createMinistry(input: z.input<typeof ministrySchema>): Promise<ActionResult> {
  return run(ministrySchema, input, "ministry create", (s, d) =>
    s.supabase.from("ministries").insert({ name: d.name, slug: d.slug, description: d.description, sort_order: d.sortOrder }),
  { ok: "Ministry added.", duplicate: DUP_MINISTRY });
}

/** The ministry's current name, read before a change that replaces or hides it. */
async function ministryName(session: AdminSession, id: string): Promise<{ error: DbError; name: string | null }> {
  const { data, error } = await session.supabase.from("ministries").select("name").eq("id", id).maybeSingle();
  return { error, name: data?.name ?? null };
}

/** A ministry's name is public copy on /events: aal2, and a rename leaves a ministry.rename row. */
export async function updateMinistry(input: z.input<typeof ministryUpdateSchema>): Promise<ActionResult> {
  return run(ministryUpdateSchema, input, "ministry update", async (s, d) => {
    const before = await ministryName(s, d.id);
    if (before.error) return { error: before.error };
    const saved = await s.supabase
      .from("ministries")
      .update({ name: d.name, slug: d.slug, description: d.description, sort_order: d.sortOrder }, { count: "exact" })
      .eq("id", d.id);
    const renamed = before.name !== null && before.name !== d.name;
    const audit: PublicCopyAudit | null = renamed
      ? { action: "ministry.rename", targetId: d.id, detail: { old_name: before.name, name: d.name } }
      : null;
    return { error: saved.error, count: saved.count, audit };
  },
  { ok: "Ministry saved.", duplicate: DUP_MINISTRY }, true);
}

/**
 * Ministries are archived, never deleted: deleting would cascade to posts,
 * events and members. Archiving hides the name on /events, so it's aal2 and
 * audited (ministry.archive, with archived false for a restore).
 */
export async function setMinistryArchived(id: string, archived: boolean): Promise<ActionResult> {
  return run(profileIdSchema, id, "ministry archive", async (s, d) => {
    const before = await ministryName(s, d);
    if (before.error) return { error: before.error };
    const saved = await s.supabase.from("ministries").update({ archived: archived === true }, { count: "exact" }).eq("id", d);
    const audit: PublicCopyAudit = { action: "ministry.archive", targetId: d, detail: { name: before.name, archived: archived === true } };
    return { error: saved.error, count: saved.count, audit };
  },
  { ok: archived ? "Ministry archived." : "Ministry restored." }, true);
}

export async function addMinistryMember(input: z.input<typeof memberSchema>): Promise<ActionResult> {
  return run(memberSchema, input, "member add", (s, d) =>
    s.supabase
      .from("ministry_members")
      .upsert({ ministry_id: d.ministryId, profile_id: d.profileId, role: d.role }, { onConflict: "ministry_id,profile_id" }),
  { ok: "Member saved." });
}

export async function removeMinistryMember(ministryId: string, profileId: string): Promise<ActionResult> {
  return run(memberSchema.pick({ ministryId: true, profileId: true }), { ministryId, profileId }, "member remove", (s, d) =>
    s.supabase
      .from("ministry_members")
      .delete({ count: "exact" })
      .eq("ministry_id", d.ministryId)
      .eq("profile_id", d.profileId),
  { ok: "Member removed." });
}

const DUP_FOLDER = "There’s already a folder with that name here.";

export async function createFolder(input: z.input<typeof folderSchema>): Promise<ActionResult> {
  return run(folderSchema, input, "folder create", (s, d) =>
    s.supabase
      .from("folders")
      .insert({ name: d.name, visibility: d.visibility, ministry_id: d.ministryId, sort_order: d.sortOrder }),
  { ok: "Folder added.", duplicate: DUP_FOLDER, inUse: "That ministry no longer exists." });
}

/** Name and order only: moving a folder between audiences would silently re-share its files. */
export async function updateFolder(input: z.input<typeof folderUpdateSchema>): Promise<ActionResult> {
  return run(folderUpdateSchema, input, "folder update", (s, d) =>
    s.supabase.from("folders").update({ name: d.name, sort_order: d.sortOrder }, { count: "exact" }).eq("id", d.id),
  { ok: "Folder saved.", duplicate: DUP_FOLDER });
}

export async function deleteFolder(id: string): Promise<ActionResult> {
  return run(profileIdSchema, id, "folder delete", (s, d) =>
    s.supabase.from("folders").delete({ count: "exact" }).eq("id", d),
  { ok: "Folder deleted.", inUse: "This folder still has files. Delete or move them first." });
}

const DUP_DATE = "That date already has a key date with this label.";

export async function createKeyDate(input: z.input<typeof keyDateSchema>): Promise<ActionResult> {
  return run(keyDateSchema, input, "key date create", (s, d) =>
    s.supabase.from("key_dates").insert({ date: d.date, label: d.label, is_blackout: d.isBlackout }),
  { ok: "Key date added.", duplicate: DUP_DATE });
}

export async function updateKeyDate(input: z.input<typeof keyDateUpdateSchema>): Promise<ActionResult> {
  return run(keyDateUpdateSchema, input, "key date update", (s, d) =>
    s.supabase
      .from("key_dates")
      .update({ date: d.date, label: d.label, is_blackout: d.isBlackout }, { count: "exact" })
      .eq("id", d.id),
  { ok: "Key date saved.", duplicate: DUP_DATE });
}

export async function deleteKeyDate(id: string): Promise<ActionResult> {
  return run(profileIdSchema, id, "key date delete", (s, d) =>
    s.supabase.from("key_dates").delete({ count: "exact" }).eq("id", d),
  { ok: "Key date deleted." });
}
