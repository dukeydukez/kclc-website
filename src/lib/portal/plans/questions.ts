// Patrick Taylor's 2027 ministry plan, section by section. Every label, choice
// and branch is transcribed from docs/portal/plans/2027-planning-template.md
// (straight apostrophes there become curly ones here). The departures are the
// decisions in the plan's Global Constraints: Q1, Q2, Q8 and Q83 aren't asked,
// Q56–Q58 are budget lines and Q61 is event cards. Spec §16 then matches the
// questions to Patrick's Word form, which admins type in: what the Word form
// doesn't ask is optional, and the fields it adds use its wording. A question's
// id is its key in PlanContent (content.ts).
import {
  eventsApply,
  eventsShown,
  FUNDING_SOURCES,
  QUARTER_STATUSES,
  REVIEW_FREQUENCIES,
  SAFEGUARDING_CHOICES,
  safeguardingApplies,
  safeguardingShown,
  SPENDING_CHOICES,
  spendingApplies,
  spendingShown,
  SUPPORT_TEAMS,
  volunteersApply,
  volunteersShown,
  YES_NO,
  YES_NO_UNSURE,
  type BudgetLine,
  type EventCard,
  type PlanContent,
} from "./content";

export type SectionKey =
  | "profile"
  | "purpose"
  | "goals"
  | "months"
  | "calendar"
  | "people"
  | "budget"
  | "events"
  | "experience"
  | "accountability";

export type QuestionKind =
  | "text"
  | "long"
  | "date"
  | "number"
  | "choice"
  | "multi"
  | "goals"
  | "quarters"
  | "budgetLines"
  | "eventCards"
  | "measures"
  | "confirm";

export type Question = {
  id: string;
  label: string;
  help?: string;
  kind: QuestionKind;
  choices?: readonly string[];
  required: "yes" | "no" | { when: (c: PlanContent) => boolean };
  showWhen?: (c: PlanContent) => boolean;
};

export type PlanSection = {
  number: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  key: SectionKey;
  title: string;
  intro?: string;
  questions: readonly Question[];
};

/** One field inside a goals, quarters or measures answer. */
export type QuestionPart = {
  key: string;
  label: string;
  kind: "text" | "long" | "choice" | "multi";
  required: boolean;
  /** How the missing list names this part when its label alone is ambiguous. */
  missingLabel?: string;
  /** This part's own choices, when its question's choices are for another part. */
  choices?: readonly string[];
};

/** One field on a budget line or an event card. */
export type ItemField<K extends string> = {
  key: K;
  label: string;
  kind: "text" | "long" | "month" | "money" | "choice";
  required: boolean;
  help?: string;
};

const yes = "yes" as const;
const no = "no" as const;

const long = (id: string, label: string, required: Question["required"], help?: string): Question => ({
  id,
  label,
  kind: "long",
  required,
  ...(help ? { help } : {}),
});
const text = (id: string, label: string, required: Question["required"]): Question => ({ id, label, kind: "text", required });

const MONTH_HELP =
  "Include: proposed activity/contribution, audience and intended outcome, owner and proposed date. If no standalone activity is planned, describe how your ministry will support the theme through its normal ministry activities.";

const MONTHS = [
  ["january", "January: Consecration"],
  ["february", "February: Love & Missions"],
  ["march", "March: Life Management"],
  ["april", "April: Relationship"],
  ["may", "May: Health"],
  ["june", "June: Evangelism"],
  ["july", "July: Faith"],
  ["august", "August: Family"],
  ["september", "September: Outreach"],
  ["october", "October: Leadership"],
  ["november", "November: Worship"],
  ["december", "December: Prophetic"],
] as const;

const QUARTERS = [
  ["quarter1", "Q1 Jan–Mar: major milestones and dates", "Q1 support teams", "Q1 status"],
  ["quarter2", "Q2 Apr–Jun: major milestones and dates", "Q2 support teams", "Q2 status"],
  ["quarter3", "Q3 Jul–Sep: major milestones and dates", "Q3 support teams", "Q3 status"],
  ["quarter4", "Q4 Oct–Dec: major milestones and dates", "Q4 support teams", "Q4 status"],
] as const;

const MEASURES = [
  ["participation", "Participation/attendance target", "text", true],
  ["milestone", "Key program milestone", "long", true],
  ["resources", "Budget/resource target", "text", false],
  ["otherMeasure", "Other (describe): target", "text", false], // the Word form’s Other row
] as const;

const measureQuestion = ([id, label, , required]: (typeof MEASURES)[number]): Question => ({
  id,
  label,
  kind: "measures",
  choices: REVIEW_FREQUENCIES,
  required: required ? yes : no,
});

/** The fields inside each goals, quarters and measures question, keyed by question id. */
export const QUESTION_PARTS: Readonly<Record<string, readonly QuestionPart[]>> = {
  ...Object.fromEntries(
    ([1, 2, 3] as const).map((n) => [
      `goal${n}`,
      [
        { key: "goal", label: `Goal ${n}`, kind: "long", required: true },
        { key: "measure", label: `How will Goal ${n} be measured?`, kind: "long", required: true },
        { key: "targetDate", label: "Target date", kind: "text", required: true, missingLabel: `Goal ${n} target date` },
      ],
    ]),
  ),
  ...Object.fromEntries(
    QUARTERS.map(([id, milestones, support, status]) => [
      id,
      [
        { key: "milestones", label: milestones, kind: "long", required: true },
        { key: "support", label: support, kind: "multi", required: false },
        { key: "status", label: status, kind: "choice", required: false, choices: QUARTER_STATUSES },
      ],
    ]),
  ),
  ...Object.fromEntries(
    MEASURES.map(([id, label, kind, required]) => [
      id,
      [
        { key: "target", label, kind, required },
        { key: "frequency", label: "Review frequency", kind: "choice", required, missingLabel: `${label}: review frequency` },
        { key: "owner", label: "Owner", kind: "text", required, missingLabel: `${label}: owner` },
      ],
    ]),
  ),
};

/** A budget line (Q56–Q58). Item, cost and source are needed; the rest are optional. */
export const BUDGET_LINE_FIELDS: readonly ItemField<keyof BudgetLine & string>[] = [
  { key: "item", label: "Item/initiative", kind: "text", required: true },
  { key: "month", label: "Linked month", kind: "month", required: false },
  { key: "note", label: "Linked date/activity", kind: "text", required: false },
  { key: "costCents", label: "Estimated cost", kind: "money", required: true },
  { key: "source", label: "Funding source", kind: "choice", required: true },
  { key: "lowerCost", label: "Lower-cost alternative", kind: "text", required: false },
];

type DeliveryRow = "approvals" | "venue" | "volunteers" | "media" | "budget" | "followUp";

/** A delivery row of the event card, then the Word form's responsible person and due date for it. */
const deliveryRow = (key: DeliveryRow, label: string): ItemField<keyof EventCard & string>[] => [
  { key, label, kind: "long", required: false },
  { key: `${key}Owner`, label: `${label}: responsible person`, kind: "text", required: false },
  { key: `${key}Due`, label: `${label}: due date`, kind: "text", required: false },
];

/**
 * An event card: Patrick's 13 companion-form fields, with the Word form's
 * responsible person and due date after each delivery row. Only the name and
 * date are needed; the date is free text, as the ministry wrote it.
 */
export const EVENT_CARD_FIELDS: readonly ItemField<keyof EventCard & string>[] = [
  { key: "name", label: "Event/activity name", kind: "text", required: true },
  { key: "theme", label: "Linked theme/priority", kind: "text", required: false },
  { key: "purpose", label: "Purpose and audience", kind: "long", required: false },
  { key: "date", label: "Proposed date, time and location", kind: "text", required: true },
  { key: "owner", label: "Owner/support teams", kind: "text", required: false },
  ...deliveryRow("approvals", "Approvals"),
  ...deliveryRow("venue", "Venue/facilities/equipment"),
  ...deliveryRow("volunteers", "Volunteers/safeguarding"),
  ...deliveryRow("media", "Media/communications"),
  ...deliveryRow("budget", "Budget/funding"),
  ...deliveryRow("followUp", "Guest follow-up"),
  { key: "measures", label: "Success measures", kind: "long", required: false },
  { key: "risks", label: "Risks/contingencies/decisions", kind: "long", required: false },
];

export const PLAN_SECTIONS: readonly PlanSection[] = [
  {
    number: 1,
    key: "profile",
    title: "Ministry Profile & Leadership",
    questions: [
      text("leader", "Ministry leader", yes),
      text("deputy", "Deputy/alternate leader", no),
      text("email", "Contact email", yes),
      text("phone", "Contact phone", no),
      { id: "datePrepared", label: "Date prepared", kind: "date", required: yes },
      text("version", "Version", no),
    ],
  },
  {
    number: 2,
    key: "purpose",
    title: "Ministry Purpose & 2027 Outcomes",
    questions: [
      long("serves", "In 2–3 sentences, whom does your ministry serve and how does it advance KCLC’s mission?", yes),
      long("growth", "How will your ministry contribute to Manifest Growth?", yes),
      long("growthProgress", "How will you know you made progress?", yes),
      long("provision", "How will your ministry contribute to Manifest Provision?", yes),
      long("provisionStewardship", "How will you know resources were stewarded effectively?", yes),
      long("impact", "How will your ministry contribute to Manifest Impact?", yes),
      long("impactMeasure", "How will you measure that impact?", yes),
    ],
  },
  {
    number: 3,
    key: "goals",
    title: "Top Three Ministry Goals",
    questions: ([1, 2, 3] as const).map((n) => ({ id: `goal${n}`, label: `Goal ${n}`, kind: "goals", required: yes })),
  },
  {
    number: 4,
    key: "months",
    title: "Monthly Theme Alignment",
    questions: [
      ...MONTHS.map(([id, label]) => long(id, label, yes, MONTH_HELP)),
      long("crossMinistrySupport", "Where do you need support from another ministry, or where could you support another team?", no),
      long("pastoralInput", "Which activities require pastoral input or collaboration?", no),
    ],
  },
  {
    number: 5,
    key: "calendar",
    title: "Rolling Delivery Calendar",
    intro: "Include planning and delivery milestones, not just event dates.",
    questions: QUARTERS.map(([id, label]) => ({ id, label, kind: "quarters", choices: SUPPORT_TEAMS, required: yes })),
  },
  {
    number: 6,
    key: "people",
    title: "People, Capacity & Volunteer Needs",
    questions: [
      // In the order of the Word form's people table, each row ending with its owner.
      long("capacity", "Describe your current ministry/team capacity", yes),
      long("training", "What other training or development does the ministry team need?", no),
      text("leadOwner", "Ministry lead: owner (name)", no),
      text("volunteerCount", "Number of current volunteers", yes),
      { id: "volunteersNeeded", label: "Are additional volunteers needed in 2027?", kind: "choice", choices: YES_NO_UNSURE, required: no },
      {
        ...long("volunteerNeeds", "Describe additional volunteer/recruitment/training needs", { when: volunteersApply }),
        showWhen: volunteersShown,
      },
      text("volunteersOwner", "Volunteers: owner (name)", no),
      {
        id: "safeguarding",
        label: "Do ministry activities involve children/families requiring safeguarding arrangements?",
        kind: "choice",
        choices: SAFEGUARDING_CHOICES,
        required: no,
      },
      {
        ...long("safeguardingProcess", "Describe the current safeguarding process and support required", {
          when: safeguardingApplies,
        }),
        showWhen: safeguardingShown,
      },
      { ...text("safeguardsOwner", "Children and family safeguards: owner (name)", no), showWhen: safeguardingShown },
      long("coordination", "Cross-ministry coordination needs", no),
      text("coordinationOwner", "Cross-ministry coordination: owner (name)", no),
    ],
  },
  {
    number: 7,
    key: "budget",
    title: "Budget & Stewardship",
    questions: [
      { id: "spending", label: "Does your ministry anticipate any spending in 2027?", kind: "choice", choices: SPENDING_CHOICES, required: no },
      {
        id: "budgetLines",
        label: "Proposed budget items",
        help: "For each item, enter the linked date or activity, the estimated cost and the funding source.",
        kind: "budgetLines",
        choices: FUNDING_SOURCES,
        required: { when: spendingApplies },
        showWhen: spendingShown,
      },
      { ...long("alternatives", "Lower-cost alternatives or cost-management opportunities", no), showWhen: spendingShown },
    ],
  },
  {
    number: 8,
    key: "events",
    title: "Major Events & Initiatives",
    questions: [
      { id: "events", label: "Are you proposing any major events or initiatives in 2027?", kind: "choice", choices: YES_NO, required: no },
      {
        id: "eventCards",
        label: "List proposed major events/initiatives",
        help: "Add one card for each major event or initiative. Only the name and date are needed to submit.",
        kind: "eventCards",
        required: { when: eventsApply },
        showWhen: eventsShown,
      },
    ],
  },
  {
    number: 9,
    key: "experience",
    title: "KCLC Experience: Welcome • Belong • Grow",
    questions: [
      long("welcome", "WELCOME: What will you do to make arrival and first contact easy, warm and inclusive?", yes),
      long("welcomeMeasure", "How will you know it worked?", yes),
      long("belong", "BELONG: What will you do to build relationships, connection and follow-up?", yes),
      long("belongMeasure", "How will you know it worked?", yes),
      long("grow", "GROW: What discipleship, service or pastoral-care pathways will you create?", yes),
      long("growMeasure", "How will you know it worked?", yes),
    ],
  },
  {
    number: 10,
    key: "accountability",
    title: "Reporting, Accountability & Submission",
    questions: [
      ...MEASURES.slice(0, 3).map(measureQuestion),
      text("otherIndicator", "Other indicator or milestone", no),
      measureQuestion(MEASURES[3]),
      long("risks", "What could prevent the ministry from successfully delivering this plan?", no),
      long("decisionsNeeded", "What decisions or approvals are needed from leadership?", no),
      long("supportNeeded", "What support is required from Operations or other ministries?", no),
      long("anythingElse", "Anything else leadership should know when reviewing this plan?", no),
      text("leaderName", "Ministry leader full name", yes),
      text("dateSigned", "Date signed", no),
      { id: "confirmed", label: "I confirm this plan is complete to the best of my knowledge", kind: "confirm", required: no },
    ],
  },
];

/** The section's questions that apply: everything but what an explicit No hides (Patrick's branches). */
export function visibleQuestions(section: PlanSection, c: PlanContent): Question[] {
  return section.questions.filter((q) => q.showWhen?.(c) ?? true);
}
