import "server-only";

// The sensitive folder record (portal.sensitive_access_log) for super admins.
// Reads as the super admin's own session: RLS lets only approved super admins
// at aal2 select it, and nobody writes it through the API. Names are snapshots
// taken when each row was written.
import { z } from "zod";
import type { Database } from "../database.types";
import type { AdminLoad } from "./load";
import { logFailure, requireSuperAdmin } from "./guard";

export const SENSITIVE_ACCESS_PAGE = 100;

export type SensitiveAccessEntry = {
  id: number;
  at: string;
  actorName: string;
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

const COLUMNS = "id, at, actor_name, kind, folder_name, file_name";

/** Newest first, 100 a page, keyset on id; an optional folder filter. Fails closed. */
export async function loadSensitiveAccess(input: { folderId?: string; before?: string }): Promise<AdminLoad<SensitiveAccessData>> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { kind: "error" };
  const { folderId, before } = parsed.data;
  try {
    const session = await requireSuperAdmin();
    if (!session) return { kind: "forbidden", superAdmin: false, superOnly: true };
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
    const rows = log.data ?? [];
    const page = rows.slice(0, SENSITIVE_ACCESS_PAGE);
    return {
      kind: "ok",
      superAdmin: true,
      data: {
        entries: page.map((r) => ({
          id: r.id,
          at: r.at,
          actorName: r.actor_name,
          kind: r.kind,
          folderName: r.folder_name,
          fileName: r.file_name,
        })),
        folders: folders.data ?? [],
        folderId: folderId?.toLowerCase() ?? null,
        older: rows.length > SENSITIVE_ACCESS_PAGE ? (page.at(-1)?.id ?? null) : null,
      },
    };
  } catch (err) {
    logFailure("sensitive access load", err);
    return { kind: "error" };
  }
}
