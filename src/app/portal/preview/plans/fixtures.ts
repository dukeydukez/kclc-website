// Fixture rows for the dev-only plans preview, run through the same
// buildPlanBoard as the real page. Invented ministries.
import { type PlanBoard, type PlanBoardRaw, buildPlanBoard } from "@/lib/portal/plans/view";
import { fullPlan } from "@/lib/portal/plans/fixtures/fullPlan";

const M = {
  youth: "10000000-0000-4000-8000-000000000001",
  worship: "10000000-0000-4000-8000-000000000002",
  outreach: "10000000-0000-4000-8000-000000000003",
  children: "10000000-0000-4000-8000-000000000004",
  prayer: "10000000-0000-4000-8000-000000000005",
  hospitality: "10000000-0000-4000-8000-000000000006",
};

const RAW: Omit<PlanBoardRaw, "dates" | "entryRoute" | "memberOf"> = {
  ministries: [
    { id: M.youth, name: "Youth", sort_order: 1 },
    { id: M.worship, name: "Worship", sort_order: 2 },
    { id: M.outreach, name: "Outreach", sort_order: 3 },
    { id: M.children, name: "Children", sort_order: 4 },
    { id: M.prayer, name: "Prayer", sort_order: 5 },
    { id: M.hospitality, name: "Hospitality and Welcome", sort_order: 6 },
  ],
  plans: [
    { ministry_id: M.youth, status: "revised", review_state: "with_reviewers", submitted_at: "2027-02-01T21:15:00Z", draft_saved_at: "2027-02-01T21:10:00Z", content: fullPlan },
    { ministry_id: M.worship, status: "final", review_state: "with_reviewers", submitted_at: "2027-01-29T15:40:00Z" },
    { ministry_id: M.outreach, status: "initial", review_state: "revising", submitted_at: "2027-01-10T18:05:00Z", draft_saved_at: "2027-01-14T16:20:00Z", content: fullPlan },
    // A draft with Section 1 done and Section 2 started: "Draft in progress", 1 of 10.
    { ministry_id: M.children, status: "not_started", review_state: "draft", submitted_at: null, draft_saved_at: "2026-12-15T14:30:00Z", content: { leader: "Grace Adeyemi", email: "children@kclcministries.org", datePrepared: "2026-12-15", serves: "Children from birth to grade 6 and their families." } },
    { ministry_id: M.prayer, status: "not_started", review_state: "draft", submitted_at: null },
    { ministry_id: M.hospitality, status: "initial", review_state: "with_reviewers", submitted_at: "2027-01-11T14:00:00Z", draft_saved_at: "2027-01-11T13:55:00Z", content: fullPlan },
  ],
  latest: [
    { ministry_id: M.youth, content: { spending: "Yes", budgetLines: [{ costCents: 240000 }, { costCents: 35050 }] } },
    { ministry_id: M.worship, content: { spending: "Yes", budgetLines: [{ costCents: 180000 }] } },
    { ministry_id: M.outreach, content: { spending: "No" } },
    { ministry_id: M.hospitality, content: { spending: "Yes", budgetLines: [{ costCents: 42000 }] } },
  ],
  comments: [
    { ministry_id: M.youth, parent_id: null, kind: "comment", resolved_at: null },
    { ministry_id: M.youth, parent_id: null, kind: "comment", resolved_at: null },
    { ministry_id: M.outreach, parent_id: null, kind: "comment", resolved_at: null },
    { ministry_id: M.outreach, parent_id: null, kind: "offline_note", resolved_at: null },
  ],
};

const DATES = { initial_due: "2027-01-11", revised_due: "2027-02-01", board_signoff: "2027-03-07" };

/** Mid-January, so the two unstarted plans read Late. */
const PREVIEW_NOW = new Date("2027-01-15T15:00:00Z");

/**
 * `admin`: the whole board, signed in at aal2, so rows they can enter get the
 * Word form link. `leadership`: the whole board. `writer`: someone in Youth and
 * Prayer, who sees only those two. `dates: false` clears the dates.
 */
export function previewBoard({ as, dates = true }: { as: "admin" | "leadership" | "writer"; dates?: boolean }): PlanBoard {
  const writerOf = [M.youth, M.prayer];
  const ministries = as === "writer" ? RAW.ministries.filter((m) => writerOf.includes(m.id)) : RAW.ministries;
  return buildPlanBoard(
    {
      ...RAW,
      ministries,
      dates: dates ? DATES : null,
      entryRoute: as === "admin",
      memberOf: as === "writer" ? writerOf : [],
    },
    PREVIEW_NOW,
  );
}
