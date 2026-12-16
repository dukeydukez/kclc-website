import "server-only";

// The sensitive folder record (portal.sensitive_access_log) for super admins.
// Reads as the super admin's own session: RLS lets only approved super admins
// at aal2 select it (portal.can_manage_sensitive, no two-step date grace), and
// nobody writes it through the API. Names are snapshots taken when each row
// was written; each person's sign-in email (portal.sensitive_actor_emails)
// sits beside the name, so a renamed profile can't pass as someone else.
import { z } from "zod";
import type { Database } from "../database.types";
import type { AdminLoad } from "./load";
import { type AdminSession, logFailure, requireAal2, requireSuperAdmin } from "./guard";

export const SENSITIVE_ACCESS_PAGE = 100;

export type SensitiveAccessEntry = {
  id: number;
  at: string;
  actorName: string;
  /** The person's sign-in email now, or null when the account is gone. */
  actorEmail: string | null;
  kind: Database["public"]["Enums"]["sensitive_access_kind"];
  folderName: string;
  fileName: string | null;
};

export type SensitiveAccessData = {
  entries: SensitiveAccessEntry[];
  /** The sensitive folders, for the filter. */
  folders: { id: string; name: string }[];
  /** The filter in use, or null for every folder. */
  folderId: string | null;
  /** The cursor for the next (older) page, or null on the last page. */
  older: number | null;
};

const inputSchema = z.object({
  folderId: z.uuid().optional(),
  before: z.coerce.number().int().positive().optional(),
});

const COLUMNS = "id, at, actor_id, actor_name, kind, folder_name, file_name";

type LogRow = {
  id: number;
  at: string;
  actor_id: string | null;
  actor_name: string;
  kind: SensitiveAccessEntry["kind"];
  folder_name: string;
  file_name: string | null;
};

/** Sign-in email by person, for the people on this page. Throws on a read error. */
async function emailsFor(session: AdminSession, rows: readonly LogRow[]): Promise<ReadonlyMap<string, string>> {
  const ids = [...new Set(rows.flatMap((r) => (r.actor_id ? [r.actor_id] : [])))];
  if (ids.length === 0) return new Map();
  const { data, error } = await session.supabase.schema("portal").rpc("sensitive_actor_emails", { p_actors: ids });
  if (error) throw error;
  return new Map((data ?? []).map((r) => [r.id, r.email]));
}

function entryOf(r: LogRow, emails: ReadonlyMap<string, string>): SensitiveAccessEntry {
  return {
    id: r.id,
    at: r.at,
    actorName: r.actor_name,
    actorEmail: (r.actor_id && emails.get(r.actor_id)) || null,
    kind: r.kind,
    folderName: r.folder_name,
    fileName: r.file_name,
  };
}

/** Newest first, 100 a page, keyset on id; an optional folder filter. Super admins at aal2 only. Fails closed. */
export async function loadSensitiveAccess(input: { folderId?: string; before?: string }): Promise<AdminLoad<SensitiveAccessData>> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { kind: "error" };
  const { folderId, before } = parsed.data;
  let superAdmin = false;
  try {
    const session = await requireSuperAdmin();
    if (!session) return { kind: "forbidden", superAdmin: false, superOnly: true };
    superAdmin = true;
    // Security review M1: aal2 explicitly, whatever the two-step date says.
    if (!(await requireAal2(session))) return { kind: "forbidden", superAdmin: true };
    let query = session.supabase.from("sensitive_access_log").select(COLUMNS);
    if (folderId) query = query.eq("folder_id", folderId.toLowerCase());
    if (before) query = query.lt("id", before);
    const [log, folders] = await Promise.all([
      query.order("id", { ascending: false }).limit(SENSITIVE_ACCESS_PAGE + 1),
      session.supabase.from("folders").select("id, name").eq("sensitive", true).order("name"),
    ]);
    const failed = log.error ?? folders.error;
    if (failed) {
      logFailure("sensitive access load", failed);
      return { kind: "error", superAdmin: true };
    }
    const rows = (log.data ?? []) as LogRow[];
    const page = rows.slice(0, SENSITIVE_ACCESS_PAGE);
    const emails = await emailsFor(session, page);
    return {
      kind: "ok",
      superAdmin: true,
      data: {
        entries: page.map((r) => entryOf(r, emails)),
        folders: folders.data ?? [],
        folderId: folderId?.toLowerCase() ?? null,
        older: rows.length > SENSITIVE_ACCESS_PAGE ? (page.at(-1)?.id ?? null) : null,
      },
    };
  } catch (err) {
    logFailure("sensitive access load", err);
    return superAdmin ? { kind: "error", superAdmin: true } : { kind: "error" };
  }
}
