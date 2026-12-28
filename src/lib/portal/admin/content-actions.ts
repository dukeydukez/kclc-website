"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import type { Json } from "../database.types";
import { SENSITIVE_COPY } from "../files/sensitive";
import {
  type AdminSession,
  GENERIC,
  NEEDS_AAL2,
  NOT_ADMIN,
  NOT_SUPER_ADMIN,
  logAdminEvent,
  logFailure,
  requireAal2,
  requireAdmin,
  requireSuperAdmin,
} from "./guard";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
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

/** A check after the admin gate and before the work: refusal copy, or null to go on. */
type PreCheck<T> = (session: AdminSession, data: T) => Promise<string | null>;

/**
 * Validate, gate, run, then map the database outcome to plain copy.
 * `publicCopy` marks a change to names the public /events page shows: it also
 * needs aal2, writes the work's audit row and refreshes /events. `pre` runs
 * after the gate and can refuse before any table call.
 */
async function run<S extends z.ZodType>(
  schema: S,
  input: unknown,
  where: string,
  work: (session: AdminSession, data: z.output<S>) => PromiseLike<Outcome>,
  copy: { ok: string; duplicate?: string; inUse?: string; refused?: string },
  publicCopy = false,
  pre?: PreCheck<z.output<S>>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? GENERIC);
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const session = await requireAdmin();
  if (!session) return fail(NOT_ADMIN);
  if (publicCopy && !(await requireAal2(session))) return fail(NEEDS_AAL2);
  const refused = pre ? await pre(session, parsed.data) : null;
  if (refused) return fail(refused);
  try {
    const { error, count, audit } = await work(session, parsed.data);
    if (error?.code === "23505" && copy.duplicate) return fail(copy.duplicate);
    if (error?.code === "23503" && copy.inUse) return fail(copy.inUse);
    if (error?.code === "42501" && copy.refused) return fail(copy.refused);
    if (error) {
      logFailure(where, error);
      return fail(GENERIC);
    }
    if (count === 0) return fail("That item no longer exists. Refresh the page.");
    // Through portal.log_admin_event: the database stamps the actor. A failure is logged and doesn't undo the change.
    if (audit) await logAdminEvent(session, audit.action, "ministry", audit.targetId, audit.detail);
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

/**
 * Security review M1: a sensitive ministry's members change only from a
 * session at aal2, whatever the two-step date says. The membership guard in
 * the database (portal.can_manage_sensitive) refuses anyone else. Fails closed.
 */
async function sensitiveMembersCheck(session: AdminSession, data: { ministryId: string }): Promise<string | null> {
  const { data: sensitive, error } = await session.supabase
    .schema("portal")
    .rpc("ministry_has_sensitive_folder", { p_ministry: data.ministryId });
  if (error) {
    logFailure("sensitive ministry check", error);
    return GENERIC;
  }
  if (sensitive !== true) return null;
  return (await requireAal2(session)) ? null : NEEDS_AAL2;
}

export async function addMinistryMember(input: z.input<typeof memberSchema>): Promise<ActionResult> {
  return run(memberSchema, input, "member add", (s, d) =>
    s.supabase
      .from("ministry_members")
      .upsert({ ministry_id: d.ministryId, profile_id: d.profileId, role: d.role }, { onConflict: "ministry_id,profile_id" }),
  { ok: "Member saved.", refused: SENSITIVE_COPY.membersLocked }, false, sensitiveMembersCheck);
}

export async function removeMinistryMember(ministryId: string, profileId: string): Promise<ActionResult> {
  return run(memberSchema.pick({ ministryId: true, profileId: true }), { ministryId, profileId }, "member remove", (s, d) =>
    s.supabase
      .from("ministry_members")
      .delete({ count: "exact" })
      .eq("ministry_id", d.ministryId)
      .eq("profile_id", d.profileId),
  { ok: "Member removed.", refused: SENSITIVE_COPY.membersLocked }, false, sensitiveMembersCheck);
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

const sensitiveSchema = z.object({ folderId: z.uuid(), on: z.boolean() });
const SENSITIVE_ERRORS: Record<string, string> = {
  "42501": NOT_SUPER_ADMIN,
  "22023": "Only a ministry folder can be sensitive.",
  "23514": "This folder holds attachments from Updates or a plan’s Word file. Move or remove them first.",
};

/**
 * The Sensitive switch on a ministry folder: super admins only. The database
 * checks again (portal.set_folder_sensitive) and writes the folder.sensitive
 * audit row itself.
 */
export async function setFolderSensitive(folderId: string, on: boolean): Promise<ActionResult> {
  const parsed = sensitiveSchema.safeParse({ folderId, on });
  if (!parsed.success) return fail(GENERIC);
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const session = await requireSuperAdmin();
  if (!session) return fail(NOT_SUPER_ADMIN);
  // Security review M1: aal2 explicitly, whatever the two-step date says.
  if (!(await requireAal2(session))) return fail(NEEDS_AAL2);
  try {
    const { error } = await session.supabase
      .schema("portal")
      .rpc("set_folder_sensitive", { p_folder: parsed.data.folderId.toLowerCase(), p_on: parsed.data.on });
    if (error) {
      const known = error.code ? SENSITIVE_ERRORS[error.code] : undefined;
      if (known) return fail(known);
      logFailure("folder sensitive", error);
      return fail(GENERIC);
    }
  } catch (err) {
    logFailure("folder sensitive", err);
    return fail(GENERIC);
  }
  revalidatePath("/portal/admin", "layout");
  revalidatePath("/portal/files", "layout");
  return {
    ok: true,
    message: parsed.data.on ? "This folder now needs a two-step code to open." : "This folder no longer needs a two-step code.",
  };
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
