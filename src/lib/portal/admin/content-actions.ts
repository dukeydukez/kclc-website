"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { type AdminSession, GENERIC, NOT_ADMIN, logFailure, requireAdmin } from "./guard";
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

const fail = (error: string): ActionResult => ({ ok: false, error });

/** Validate, gate, run, then map the database outcome to plain copy. */
async function run<S extends z.ZodType>(
  schema: S,
  input: unknown,
  where: string,
  work: (session: AdminSession, data: z.output<S>) => PromiseLike<{ error: DbError; count?: number | null }>,
  copy: { ok: string; duplicate?: string; inUse?: string },
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? GENERIC);
  const session = await requireAdmin();
  if (!session) return fail(NOT_ADMIN);
  try {
    const { error, count } = await work(session, parsed.data);
    if (error?.code === "23505" && copy.duplicate) return fail(copy.duplicate);
    if (error?.code === "23503" && copy.inUse) return fail(copy.inUse);
    if (error) {
      logFailure(where, error);
      return fail(GENERIC);
    }
    if (count === 0) return fail("That item no longer exists. Refresh the page.");
  } catch (err) {
    logFailure(where, err);
    return fail(GENERIC);
  }
  revalidatePath("/portal/admin", "layout");
  return { ok: true, message: copy.ok };
}

const DUP_MINISTRY = "A ministry with that short name already exists.";

export async function createMinistry(input: z.input<typeof ministrySchema>): Promise<ActionResult> {
  return run(ministrySchema, input, "ministry create", (s, d) =>
    s.supabase.from("ministries").insert({ name: d.name, slug: d.slug, description: d.description, sort_order: d.sortOrder }),
  { ok: "Ministry added.", duplicate: DUP_MINISTRY });
}

export async function updateMinistry(input: z.input<typeof ministryUpdateSchema>): Promise<ActionResult> {
  return run(ministryUpdateSchema, input, "ministry update", (s, d) =>
    s.supabase
      .from("ministries")
      .update({ name: d.name, slug: d.slug, description: d.description, sort_order: d.sortOrder }, { count: "exact" })
      .eq("id", d.id),
  { ok: "Ministry saved.", duplicate: DUP_MINISTRY });
}

/** Ministries are archived, never deleted: deleting would cascade to posts, events and members. */
export async function setMinistryArchived(id: string, archived: boolean): Promise<ActionResult> {
  return run(profileIdSchema, id, "ministry archive", (s, d) =>
    s.supabase.from("ministries").update({ archived: archived === true }, { count: "exact" }).eq("id", d),
  { ok: archived ? "Ministry archived." : "Ministry restored." });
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

const DUP_FOLDER = "There's already a folder with that name here.";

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
