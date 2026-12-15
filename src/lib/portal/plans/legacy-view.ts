// LEGACY: the old file-picker tracker, kept only so PlanBoard.tsx, PlanFileButton.tsx
// and the preview compile until Task 8 retires them. New code uses load.ts and view.ts.
// Pure shaping for the 2027 plan board, shared by the loader, the screen and
// the preview. The editable flag mirrors the ministry_plans RLS and guard
// (20261215000200_portal_plans.sql): leadership edits every row, a lead edits
// the ministries they lead. The database checks again on every save.
import type { PlanStatus } from "../database.aliases";
import { formatDay } from "../files/view";
import { PLAN_STATUS_KEYS } from "./statuses";

export const NO_CHANGES = "No changes yet";
const FORMER = "A former member";
const HIDDEN_FILE = "A file you can’t open";

export type PlanFile = { id: string; name: string };

export type PlanRow = {
  ministryId: string;
  ministryName: string;
  status: PlanStatus;
  updatedAt: string | null;
  updatedByName: string | null;
  file: PlanFile | null;
  editable: boolean;
  /** False when the ministry has no folder the caller can see, so no file can be chosen. */
  hasFolder: boolean;
  fileChoices: PlanFile[];
};

export type PlanBoard = { rows: PlanRow[]; canSeeAll: boolean; formUrl: string | null };

export type PlanRaw = {
  /** Active ministries only. */
  ministries: { id: string; name: string; sort_order: number }[];
  plans: { ministry_id: string; status: PlanStatus; file_id: string | null; updated_at: string | null; updated_by: string | null }[];
  folders: { id: string; ministry_id: string | null }[];
  files: { id: string; name: string; folder_id: string }[];
  people: { id: string; full_name: string }[];
  /** Ministry ids the caller leads. */
  leadOf: string[];
  leadership: boolean;
  formUrl: string | null;
};

/** How many plans sit at each status, zeros included. */
export function planSummary(rows: readonly PlanRow[]): Record<PlanStatus, number> {
  const zero = Object.fromEntries(PLAN_STATUS_KEYS.map((k) => [k, 0])) as Record<PlanStatus, number>;
  return rows.reduce((acc, r) => ({ ...acc, [r.status]: acc[r.status] + 1 }), zero);
}

/** "December 14, 2026" in Toronto, or "No changes yet" for a plan nobody has touched. */
export function lastChangeLabel(updatedAt: string | null): string {
  return updatedAt ? formatDay(updatedAt) : NO_CHANGES;
}

export function buildPlanBoard(raw: PlanRaw): PlanBoard {
  const plans = new Map(raw.plans.map((p) => [p.ministry_id, p]));
  const names = new Map(raw.people.map((p) => [p.id, p.full_name]));
  const leads = new Set(raw.leadOf);
  const folderMinistry = new Map(raw.folders.map((f) => [f.id, f.ministry_id]));
  const ministriesWithFolder = new Set(raw.folders.map((f) => f.ministry_id));

  const rows = [...raw.ministries]
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .flatMap((m): PlanRow[] => {
      const plan = plans.get(m.id);
      if (!plan) return [];
      const choices = raw.files.filter((f) => folderMinistry.get(f.folder_id) === m.id).map((f) => ({ id: f.id, name: f.name }));
      const current = plan.file_id ? (choices.find((f) => f.id === plan.file_id) ?? { id: plan.file_id, name: HIDDEN_FILE }) : null;
      // Keep a set file the caller can't list in the picker, so saving a status doesn't clear it.
      const fileChoices = current && !choices.some((f) => f.id === current.id) ? [current, ...choices] : choices;
      return [
        {
          ministryId: m.id,
          ministryName: m.name,
          status: plan.status,
          updatedAt: plan.updated_at,
          updatedByName: plan.updated_by ? (names.get(plan.updated_by) ?? FORMER) : null,
          file: current,
          editable: raw.leadership || leads.has(m.id),
          hasFolder: ministriesWithFolder.has(m.id),
          fileChoices,
        },
      ];
    });

  return { rows, canSeeAll: raw.leadership, formUrl: raw.formUrl };
}
