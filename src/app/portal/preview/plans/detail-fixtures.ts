// Fixture plan pages for the dev-only editor and reader previews, run through the
// same planViewer and planPageView as the real page. Invented plans for the
// Kings Kidz ministry; people come from the existing preview cast.
import { planViewer, type PlanCommentView, type PlanDetail, type PlanViewer } from "@/lib/portal/plans/detail";
import type { PlanContent } from "@/lib/portal/plans/content";
import { fullPlan } from "@/lib/portal/plans/fixtures/fullPlan";
import { planDatesView } from "@/lib/portal/plans/view";
import type { PlanReviewState, PlanStatus } from "@/lib/portal/database.aliases";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

export const PREVIEW_PLAN_ID = "10000000-0000-4000-8000-000000000007";
export const PREVIEW_PLAN_NAME = "Kings Kidz";
/** The revision the saved draft is at. A device copy typed against an older one reads as stale. */
export const PREVIEW_REVISION = 4;

const ME = PREVIEW_VIEWER.id;
const SAM = "p-sam";
const GRACE = "p-grace";
const JORDAN = "p-jordan";
const NAMES: Record<string, string> = {
  [ME]: PREVIEW_VIEWER.fullName,
  [SAM]: "Samuel Osei",
  [GRACE]: "Grace Adeyemi-Williamson",
  [JORDAN]: "Jordan Clarke",
};

const DATES = { initial_due: "2027-01-11", revised_due: "2027-02-01", board_signoff: "2027-03-07" };

export type ViewerKind = "lead" | "member" | "admin" | "aal1" | "reviewer" | "approver";

/** Who is looking, as the facts planViewer reads. */
function viewerFor(kind: ViewerKind, round: PlanStatus, reviewState: PlanReviewState, hasSnapshot: boolean): PlanViewer {
  const base = { uid: ME, writesPlan: true, round, reviewState, hasSnapshot, reviewerRole: false, approver: false, admin: false, aal2: false };
  switch (kind) {
    case "lead":
      return planViewer({ ...base, members: [{ profile_id: ME, role: "lead" }] });
    case "member":
      return planViewer({ ...base, members: [{ profile_id: SAM, role: "lead" }, { profile_id: ME, role: "team" }] });
    case "admin":
      return planViewer({ ...base, admin: true, aal2: true, members: [{ profile_id: GRACE, role: "lead" }] });
    case "aal1":
      return planViewer({ ...base, admin: true, aal2: false, members: [{ profile_id: GRACE, role: "lead" }] });
    case "reviewer":
      return planViewer({ ...base, reviewerRole: true, members: [{ profile_id: GRACE, role: "lead" }] });
    case "approver":
      return planViewer({ ...base, reviewerRole: true, approver: true, members: [{ profile_id: GRACE, role: "lead" }] });
  }
}

/** A plan with every section answered, for the reader. */
export const SUBMITTED: PlanContent = {
  ...fullPlan,
  leader: "Grace Adeyemi-Williamson",
  deputy: "Marcus Reid",
  email: "kingskidz@example.org",
  phone: "705-555-0142",
  datePrepared: "2027-01-08",
  version: "Initial plan",
  serves: "Children from nursery to Grade 6 and the parents who bring them, every Sunday and at two holiday programs.",
  growth: "A monthly family devotion night that keeps the Manifest Growth theme in the home, not only on Sundays.",
  growthProgress: "Families at devotion nights, and children who can say the monthly verse by memory.",
  provision: "Twelve trained volunteers and a shared supply cupboard with the Youth team.",
  provisionStewardship: "Every purchase goes through the ministry lead and stays inside the approved budget.",
  impact: "A summer outreach day in the parking lot and a Christmas gift drive with Prison Ministry families.",
  impactMeasure: "New families who return within a month of the outreach day.",
  goal1: { goal: "Launch monthly family devotion nights", measure: "Ten nights held, 25 families on average", targetDate: "2027-12-15" },
  goal2: { goal: "Train six new classroom volunteers", measure: "Six volunteers cleared and serving", targetDate: "2027-06-30" },
  goal3: { goal: "Hold two outreach days", measure: "Two held, 40 families at each", targetDate: "2027-09-30" },
  january: "Consecration: a Sunday dedication for every child in the ministry, with parents invited to pray over them.",
  february: "Love and Missions: the children pack care kits for Prison Ministry families, led by Marcus.",
  march: "Life Management: a short series on gratitude and giving, with a savings jar for each child.",
  april: "Relationship: Easter egg hunt and a family breakfast, with Hospitality serving.",
  june: "Evangelism: summer outreach day in the parking lot with Media on photos.",
  budgetLines: [
    { item: "Easter egg hunt supplies", month: 4, note: "Candy, prizes, printed invitations", costCents: 84000, source: "KCLC budget", lowerCost: "Ask families to donate eggs" },
    { item: "Summer outreach day tents and games", month: 6, note: "Rental, games, water", costCents: 126050, source: "KCLC budget" },
  ],
  alternatives: "Borrow tables and tents from Youth, and ask families to donate eggs for Easter.",
  leaderName: "Grace Adeyemi-Williamson",
};

/** A draft the lead is still working on: section 1 done, the budget half-typed, most else open. */
export const PARTLY: PlanContent = {
  leader: "Grace Adeyemi-Williamson",
  deputy: "Marcus Reid",
  email: "kingskidz@example.org",
  phone: "705-555-0142",
  datePrepared: "2027-01-08",
  version: "Draft 1",
  serves: "Children from nursery to Grade 6 and the parents who bring them.",
  growth: "A monthly family devotion night.",
  spending: "Yes",
  budgetLines: [
    { item: "Easter egg hunt supplies", month: 4, note: "Easter egg hunt, April 3", costCents: 84000, source: "KCLC budget" },
    { item: "Summer outreach day tents and games", month: 6, note: "Rental, games, water", costCents: 126050, source: "KCLC budget" },
  ],
  alternatives: "Ask families to donate eggs for Easter.",
};

const comment = (
  id: string,
  section: number,
  authorId: string,
  body: string,
  createdAt: string,
  extra: Partial<PlanCommentView> = {},
): PlanCommentView => ({
  id,
  section,
  parentId: null,
  kind: "comment",
  discussedOn: null,
  body,
  authorId,
  authorName: NAMES[authorId] ?? "Former staff",
  createdAt,
  resolvedAt: null,
  ...extra,
});

export const COMMENTS: PlanCommentView[] = [
  comment("c1", 0, JORDAN, "A strong start. Can the next round name who covers the nursery in July and August?", "2027-01-12T15:20:00Z"),
  comment("c2", 0, GRACE, "Yes. Marcus covers July and two new volunteers cover August. I’ll add it to section 6.", "2027-01-12T19:45:00Z", { parentId: "c1" }),
  comment("c3", 4, JORDAN, "Is the Easter breakfast the same family event as the egg hunt, or a second one?", "2027-01-12T15:31:00Z"),
  comment("c4", 4, SAM, "Spoke with Grace after service. One event, the breakfast comes first.", "2027-01-13T16:10:00Z", {
    kind: "offline_note",
    discussedOn: "2027-01-10",
  }),
  comment("c5", 7, JORDAN, "The outreach tents look high. Has Operations priced a loan from another ministry?", "2027-01-12T15:44:00Z"),
  comment("c6", 7, GRACE, "Youth has two tents we can borrow. Cost drops to the games and water.", "2027-01-13T14:02:00Z", { resolvedAt: "2027-01-14T13:00:00Z" }),
];

export type ReaderState = "reviewer" | "revising" | "entered" | "final" | "approver" | "reopen" | "aal1" | "tabs";
export type EditorState = "blank" | "budget" | "restore" | "stale" | "entering" | "leadonly" | "conflict" | "revising";

type Build = {
  kind: ViewerKind;
  round: PlanStatus;
  reviewState: PlanReviewState;
  content: PlanContent;
  snapshot?: { content: PlanContent; entered?: boolean; round?: PlanStatus; by?: string };
  comments?: PlanCommentView[];
};

function detail(b: Build): PlanDetail {
  const snap = b.snapshot;
  const snapRound = snap?.round ?? (b.round === "final" ? "revised" : "initial");
  return {
    ministryId: PREVIEW_PLAN_ID,
    name: PREVIEW_PLAN_NAME,
    writesPlan: true,
    round: b.round,
    reviewState: b.reviewState,
    revision: PREVIEW_REVISION,
    draftSavedAt: "2027-01-12T14:00:00Z",
    content: b.content,
    latestSnapshot: snap
      ? {
          id: "snap-1",
          number: 1,
          round: snapRound,
          // The Initial plan went in on its due date; the Revised one before February 1.
          submittedAt: snapRound === "revised" ? "2027-01-30T16:30:00Z" : "2027-01-11T16:30:00Z",
          content: snap.content,
          enteredForMinistry: snap.entered ?? false,
          submittedByName: snap.by ?? NAMES[GRACE],
        }
      : null,
    comments: b.comments ?? [],
    viewer: viewerFor(b.kind, b.round, b.reviewState, Boolean(snap)),
    dates: planDatesView(DATES),
  };
}

export function previewEditorPlan(state: EditorState): { plan: PlanDetail; entering: boolean; conflict: boolean } {
  const lead = (content: PlanContent, extra: Partial<Build> = {}) =>
    detail({ kind: "lead", round: "not_started", reviewState: "draft", content, ...extra });
  switch (state) {
    case "blank":
      return { plan: lead({}), entering: false, conflict: false };
    case "restore":
    case "stale":
    case "budget":
      return { plan: lead(PARTLY), entering: false, conflict: false };
    case "conflict":
      return { plan: lead(PARTLY), entering: false, conflict: true };
    case "leadonly":
      return { plan: detail({ kind: "member", round: "not_started", reviewState: "draft", content: PARTLY }), entering: false, conflict: false };
    case "entering":
      return { plan: detail({ kind: "admin", round: "not_started", reviewState: "draft", content: {} }), entering: true, conflict: false };
    case "revising":
      return {
        plan: lead(PARTLY, { round: "initial", reviewState: "revising", snapshot: { content: SUBMITTED }, comments: COMMENTS }),
        entering: false,
        conflict: false,
      };
  }
}

export function previewReaderPlan(state: ReaderState): PlanDetail {
  switch (state) {
    case "reviewer":
      return detail({ kind: "reviewer", round: "initial", reviewState: "with_reviewers", content: SUBMITTED, snapshot: { content: SUBMITTED }, comments: COMMENTS });
    case "revising":
      return detail({
        kind: "reviewer",
        round: "initial",
        reviewState: "revising",
        content: { ...SUBMITTED, impactMeasure: "New families who return within a month, counted by the greeters." },
        snapshot: { content: SUBMITTED },
        comments: COMMENTS,
      });
    case "entered":
      return detail({
        kind: "admin",
        round: "initial",
        reviewState: "with_reviewers",
        content: SUBMITTED,
        snapshot: { content: SUBMITTED, entered: true, by: NAMES[ME] },
        comments: COMMENTS.slice(0, 2),
      });
    case "final":
      return detail({ kind: "reviewer", round: "final", reviewState: "with_reviewers", content: SUBMITTED, snapshot: { content: SUBMITTED, round: "revised" }, comments: COMMENTS });
    case "approver":
      return detail({ kind: "approver", round: "revised", reviewState: "with_reviewers", content: SUBMITTED, snapshot: { content: SUBMITTED, round: "revised" }, comments: COMMENTS });
    case "reopen":
      return detail({ kind: "approver", round: "final", reviewState: "with_reviewers", content: SUBMITTED, snapshot: { content: SUBMITTED, round: "revised" }, comments: COMMENTS });
    case "aal1":
      return detail({ kind: "aal1", round: "initial", reviewState: "with_reviewers", content: SUBMITTED, snapshot: { content: SUBMITTED }, comments: [] });
    case "tabs":
      return detail({ kind: "lead", round: "initial", reviewState: "with_reviewers", content: SUBMITTED, snapshot: { content: SUBMITTED }, comments: COMMENTS });
  }
}
