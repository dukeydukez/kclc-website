import "server-only";

// LEGACY: the old file-picker tracker, kept only so PlanBoard.tsx, PlanFileButton.tsx
// and the preview compile until Task 8 retires them. New code uses load.ts and view.ts.

// The 2027 plan board, read as the signed-in person so RLS decides: leadership
// reads every plan, a lead reads the ministries they lead, everyone else reads
// nothing and gets not_found. Fails closed: any read error is "error".
import { unstable_rethrow } from "next/navigation";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import type { PlanStatus } from "../database.aliases";
import { planningFormUrl } from "../env";
import { logPortalFailure, logPortalNotice } from "../log";
import { ReadFailed, must } from "../updates/entries";
import { type PlanBoard, type PlanRaw, buildPlanBoard } from "./legacy-view";

export type LegacyPlanLoad = { kind: "ok"; data: PlanBoard } | { kind: "signed_out" } | { kind: "not_found" } | { kind: "error" };

/** Far more files than a set of ministry folders holds; a notice is logged if it's reached. */
const FILE_LIMIT = 2000;

type PlanRowRead = { ministry_id: string; status: PlanStatus; file_id: string | null; updated_at: string | null; updated_by: string | null };

async function ledMinistries(caller: CalendarCaller): Promise<string[]> {
  const rows = must<{ ministry_id: string }[]>(
    await caller.supabase.from("ministry_members").select("ministry_id").eq("profile_id", caller.uid).eq("role", "lead"),
  );
  return (rows ?? []).map((r) => r.ministry_id);
}

async function folderFiles(caller: CalendarCaller, folderIds: string[]): Promise<PlanRaw["files"]> {
  if (folderIds.length === 0) return [];
  const files = must<PlanRaw["files"]>(
    await caller.supabase.from("files").select("id, name, folder_id").in("folder_id", folderIds).order("name").limit(FILE_LIMIT),
  );
  if ((files ?? []).length >= FILE_LIMIT) logPortalNotice(`plan board hit the ${FILE_LIMIT}-file cap; some files may be missing from the pickers`);
  return files ?? [];
}

async function names(caller: CalendarCaller, ids: readonly (string | null)[]): Promise<PlanRaw["people"]> {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (unique.length === 0) return [];
  return must<PlanRaw["people"]>(await caller.supabase.from("profiles").select("id, full_name").in("id", unique)) ?? [];
}

/** Active ministries in sort_order, each with its plan, its folder's files and who changed it last. */
export async function loadLegacyPlanBoard(): Promise<LegacyPlanLoad> {
  try {
    const caller = await calendarCaller();
    if (!caller) return { kind: "signed_out" };
    const leadOf = await ledMinistries(caller);
    if (!caller.leadership && leadOf.length === 0) return { kind: "not_found" };

    const [ministries, plans, folders] = await Promise.all([
      caller.supabase.from("ministries").select("id, name, sort_order").eq("archived", false).order("sort_order").then(must<PlanRaw["ministries"]>),
      caller.supabase.from("ministry_plans").select("ministry_id, status, file_id, updated_at, updated_by").then(must<PlanRowRead[]>),
      caller.supabase.from("folders").select("id, ministry_id").not("ministry_id", "is", null).then(must<PlanRaw["folders"]>),
    ]);
    const [files, people] = await Promise.all([
      folderFiles(caller, (folders ?? []).map((f) => f.id)),
      names(caller, (plans ?? []).map((p) => p.updated_by)),
    ]);

    const board = buildPlanBoard({
      ministries: ministries ?? [],
      plans: plans ?? [],
      folders: folders ?? [],
      files,
      people,
      leadOf,
      leadership: caller.leadership,
      formUrl: planningFormUrl(),
    });
    return { kind: "ok", data: board };
  } catch (err) {
    unstable_rethrow(err);
    logPortalFailure("plan board load", err instanceof ReadFailed ? err.cause : err);
    return { kind: "error" };
  }
}
