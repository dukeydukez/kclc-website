import "server-only";

// The 2027 plan board, read as the signed-in person so RLS decides.
// - Reviewers (leadership or approvers) get a row for every planning ministry.
// - A writer who reviews nothing goes straight to their plan when they're in one
//   planning ministry, or gets a board of their own rows when they're in several.
// - Anyone else gets not_found.
// Fails closed: any read error, or snapshot content that doesn't parse, is "error".
import { unstable_rethrow } from "next/navigation";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import type { Json } from "../database.aliases";
import { logPortalFailure } from "../log";
import { ReadFailed, must } from "../updates/entries";
import { type PlanContent, planContentSchema } from "./content";
import { type PlanBoard, type PlanBoardRaw, type PlanDatesRow, buildPlanBoard, planPath } from "./view";

export type PlanLoad =
  | { kind: "ok"; data: PlanBoard }
  | { kind: "redirect"; to: string }
  | { kind: "signed_out" }
  | { kind: "not_found" }
  | { kind: "error" };

/** portal.can_approve_plans(): the SQL re-checks role and status, so a stale flag on a demoted role is false. */
export async function canApprovePlans(caller: CalendarCaller): Promise<boolean> {
  return must<boolean>(await caller.supabase.schema("portal").rpc("can_approve_plans")) === true;
}

/** portal.session_aal2(), asked only for admins. A failed check means aal1, so plans are read-only to them. */
export async function adminAal2(caller: CalendarCaller): Promise<boolean> {
  if (!caller.admin) return false;
  const { data, error } = await caller.supabase.schema("portal").rpc("session_aal2");
  if (error) logPortalFailure("plan aal check", error);
  return !error && data === true;
}

export async function readPlanDates(caller: CalendarCaller): Promise<PlanDatesRow | null> {
  const rows = must<PlanDatesRow[]>(await caller.supabase.from("plan_dates").select("initial_due, revised_due, board_signoff"));
  return (rows ?? [])[0] ?? null;
}

/** Draft and snapshot content come back as jsonb; anything the schema refuses fails the load. */
export function parsePlanContent(content: Json): PlanContent {
  const parsed = planContentSchema.safeParse(content);
  if (!parsed.success) throw new ReadFailed({ code: "plan_content_invalid" });
  return parsed.data;
}

type Ministry = { id: string; name: string; sort_order: number; writes_plan: boolean };
type SnapshotRead = { ministry_id: string; number: number; content: Json };

/** The highest-numbered snapshot of each ministry, parsed. */
function latestSnapshots(rows: readonly SnapshotRead[]): PlanBoardRaw["latest"] {
  const latest = new Map<string, SnapshotRead>();
  for (const row of rows) {
    const seen = latest.get(row.ministry_id);
    if (!seen || row.number > seen.number) latest.set(row.ministry_id, row);
  }
  return [...latest.values()].map((s) => ({ ministry_id: s.ministry_id, content: parsePlanContent(s.content) }));
}

type PlanRowRead = Omit<PlanBoardRaw["plans"][number], "content"> & { content: Json };

async function boardRows(caller: CalendarCaller, ids: string[]) {
  if (ids.length === 0) return { plans: [], latest: [], comments: [] };
  const [plans, snapshots, comments] = await Promise.all([
    caller.supabase
      .from("ministry_plans")
      .select("ministry_id, status, review_state, submitted_at, draft_saved_at, content")
      .in("ministry_id", ids)
      .then(must<PlanRowRead[]>),
    caller.supabase.from("plan_snapshots").select("ministry_id, number, content").in("ministry_id", ids).then(must<SnapshotRead[]>),
    caller.supabase
      .from("plan_comments")
      .select("ministry_id, parent_id, kind, resolved_at")
      .in("ministry_id", ids)
      .is("parent_id", null)
      .is("resolved_at", null)
      .then(must<PlanBoardRaw["comments"]>),
  ]);
  // The draft is parsed here only to count finished sections; the board never shows it.
  // A draft that doesn't parse counts as nothing done rather than failing the whole board.
  const parsed = (plans ?? []).map(({ content, ...p }) => ({ ...p, content: planContentSchema.safeParse(content).data ?? {} }));
  return { plans: parsed, latest: latestSnapshots(snapshots ?? []), comments: comments ?? [] };
}

export async function loadPlanBoard(): Promise<PlanLoad> {
  try {
    const caller = await calendarCaller();
    if (!caller) return { kind: "signed_out" };
    const [approver, aal2, memberships, ministries] = await Promise.all([
      canApprovePlans(caller),
      adminAal2(caller),
      caller.supabase.from("ministry_members").select("ministry_id").eq("profile_id", caller.uid).then(must<{ ministry_id: string }[]>),
      caller.supabase
        .from("ministries")
        .select("id, name, sort_order, writes_plan")
        .eq("archived", false)
        .eq("writes_plan", true)
        .order("sort_order")
        .then(must<Ministry[]>),
    ]);
    const planning = (ministries ?? []).filter((m) => m.writes_plan);
    const reviewer = caller.leadership || approver;

    const mine = new Set((memberships ?? []).map((m) => m.ministry_id));
    const shown = reviewer ? planning : planning.filter((m) => mine.has(m.id));
    if (!reviewer && shown.length === 0) return { kind: "not_found" };
    if (!reviewer && shown.length === 1) return { kind: "redirect", to: planPath(shown[0].id) };

    const [rows, dates] = await Promise.all([
      boardRows(caller, shown.map((m) => m.id)),
      readPlanDates(caller),
    ]);
    const board = buildPlanBoard(
      { ministries: shown, ...rows, dates, entryRoute: aal2, memberOf: [...mine] },
      new Date(),
    );
    return { kind: "ok", data: board };
  } catch (err) {
    unstable_rethrow(err);
    logPortalFailure("plan board load", err instanceof ReadFailed ? err.cause : err);
    return { kind: "error" };
  }
}
