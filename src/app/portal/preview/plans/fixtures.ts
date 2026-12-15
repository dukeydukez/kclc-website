// Fixture rows for the dev-only plans preview, run through the same
// buildPlanBoard as the real page. Invented ministries, files and names.
import { type PlanBoard, type PlanRaw, buildPlanBoard } from "@/lib/portal/plans/legacy-view";

const M = {
  youth: "10000000-0000-4000-8000-000000000001",
  worship: "10000000-0000-4000-8000-000000000002",
  outreach: "10000000-0000-4000-8000-000000000003",
  children: "10000000-0000-4000-8000-000000000004",
  prayer: "10000000-0000-4000-8000-000000000005",
  hospitality: "10000000-0000-4000-8000-000000000006",
};

const RAW: Omit<PlanRaw, "leadOf" | "leadership" | "formUrl"> = {
  ministries: [
    { id: M.youth, name: "Youth", sort_order: 1 },
    { id: M.worship, name: "Worship", sort_order: 2 },
    { id: M.outreach, name: "Outreach", sort_order: 3 },
    { id: M.children, name: "Children", sort_order: 4 },
    { id: M.prayer, name: "Prayer", sort_order: 5 },
    { id: M.hospitality, name: "Hospitality and Welcome", sort_order: 6 },
  ],
  plans: [
    { ministry_id: M.youth, status: "revised", file_id: "f-youth-2", updated_at: "2026-12-11T21:15:00Z", updated_by: "p-ada" },
    { ministry_id: M.worship, status: "final", file_id: "f-worship", updated_at: "2026-12-09T15:40:00Z", updated_by: "p-lead" },
    { ministry_id: M.outreach, status: "initial", file_id: null, updated_at: "2026-12-02T18:05:00Z", updated_by: "p-tomas" },
    { ministry_id: M.children, status: "not_started", file_id: null, updated_at: null, updated_by: null },
    { ministry_id: M.prayer, status: "not_started", file_id: null, updated_at: null, updated_by: null },
    { ministry_id: M.hospitality, status: "initial", file_id: "f-hosp", updated_at: "2026-12-13T14:00:00Z", updated_by: "p-ada" },
  ],
  // Prayer has no folder yet.
  folders: [
    { id: "fo-youth", ministry_id: M.youth },
    { id: "fo-worship", ministry_id: M.worship },
    { id: "fo-outreach", ministry_id: M.outreach },
    { id: "fo-children", ministry_id: M.children },
    { id: "fo-hosp", ministry_id: M.hospitality },
  ],
  files: [
    { id: "f-youth-1", name: "Youth 2027 plan, first draft.docx", folder_id: "fo-youth" },
    { id: "f-youth-2", name: "Youth 2027 plan, revised.pdf", folder_id: "fo-youth" },
    { id: "f-youth-3", name: "Retreat budget.xlsx", folder_id: "fo-youth" },
    { id: "f-worship", name: "Worship 2027 plan (final).pdf", folder_id: "fo-worship" },
    { id: "f-outreach", name: "Food bank partners.pdf", folder_id: "fo-outreach" },
    { id: "f-hosp", name: "Welcome team rota and 2027 goals.docx", folder_id: "fo-hosp" },
  ],
  people: [
    { id: "p-ada", full_name: "Ada Mensah" },
    { id: "p-lead", full_name: "Corinne Baptiste" },
    { id: "p-tomas", full_name: "Tomas Arevalo" },
  ],
};

/** A sample form URL for the preview only; the real one comes from PORTAL_PLANNING_FORM_URL. */
const PREVIEW_FORM_URL = "https://forms.example.org/kclc-2027-plan";

/** `lead`: the lead of Youth and Prayer. `leadership`: the whole board. */
export function previewBoard({ as, form }: { as: "lead" | "leadership"; form: boolean }): PlanBoard {
  const leadership = as === "leadership";
  const leadOf = [M.youth, M.prayer];
  // RLS shows a lead only the plans of the ministries they lead.
  const plans = leadership ? RAW.plans : RAW.plans.filter((p) => leadOf.includes(p.ministry_id));
  return buildPlanBoard({ ...RAW, plans, leadOf: leadership ? [] : leadOf, leadership, formUrl: form ? PREVIEW_FORM_URL : null });
}
