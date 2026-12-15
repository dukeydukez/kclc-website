// The plan document: one answer per question in questions.ts, keyed by the
// question's id. Every field is optional so a half-written draft parses; what a
// submit needs is decided by readiness.ts. Unknown keys are stripped.
import { z } from "zod";
import { MAX_CENTS } from "./money";

// Choices, verbatim from docs/portal/plans/2027-planning-template.md.
export const YES_NO_UNSURE = ["Yes", "No", "Unsure"] as const; // Q49
export const SAFEGUARDING_CHOICES = ["Yes", "No", "To be confirmed"] as const; // Q52
export const SPENDING_CHOICES = ["Yes", "No", "TBD"] as const; // Q55
export const YES_NO = ["Yes", "No"] as const; // Q60
export const SUPPORT_TEAMS = [
  "Operations",
  "Events",
  "Media",
  "Administration",
  "Other",
  "No additional support required",
] as const; // Q40, Q42, Q44, Q46
export const FUNDING_SOURCES = [
  "KCLC budget",
  "Fundraising",
  "Sponsorship",
  "Participant/registration fees",
  "Donation/designated gift",
  "Shared ministry cost",
  "To be confirmed",
  "Other",
] as const; // Q58, one per budget line
// Q69, Q72, Q75: the review frequencies on Patrick's Word form (spec §16).
export const REVIEW_FREQUENCIES = ["Monthly", "Quarterly", "Every two months"] as const;
// The Word form's Status for each quarter of the delivery calendar (spec §16).
export const QUARTER_STATUSES = ["Proposed", "Approved"] as const;

const text = z.string();
/** An ISO date (`2027-01-11`), or blank while a draft is half written. */
const isoDate = z.union([z.iso.date(), z.literal("")]);
const cents = z.number().int().min(0).max(MAX_CENTS);

// The target date is free text, written as the ministry wrote it ("end of summer").
const goalSchema = z.object({ goal: text, measure: text, targetDate: text }).partial();
const quarterSchema = z
  .object({ milestones: text, support: z.array(z.enum(SUPPORT_TEAMS)), status: z.enum(QUARTER_STATUSES) })
  .partial();
const measureSchema = z.object({ target: text, frequency: z.enum(REVIEW_FREQUENCIES), owner: text }).partial();

/** Q56–Q58 as a list: the total (Q57) is computed, and each line has its own source (Q58). */
const budgetLineSchema = z
  .object({
    item: text,
    month: z.number().int().min(1).max(12).nullable(), // 1 = January; null = no linked month
    note: text,
    costCents: cents,
    source: z.enum(FUNDING_SOURCES),
    // The Word form’s lower-cost alternative.
    lowerCost: text,
  })
  .partial();

/**
 * Q61 as cards: Patrick's 13 companion-form fields, plus the Word form's
 * responsible person and due date on each delivery row. The date is free text
 * ("Proposed date, time and location", as the ministry wrote it).
 */
const eventCardSchema = z
  .object({
    name: text,
    theme: text,
    purpose: text,
    date: text,
    owner: text,
    approvals: text,
    approvalsOwner: text,
    approvalsDue: text,
    venue: text,
    venueOwner: text,
    venueDue: text,
    volunteers: text,
    volunteersOwner: text,
    volunteersDue: text,
    media: text,
    mediaOwner: text,
    mediaDue: text,
    budget: text,
    budgetOwner: text,
    budgetDue: text,
    followUp: text,
    followUpOwner: text,
    followUpDue: text,
    measures: text,
    risks: text,
  })
  .partial();

export const planContentSchema = z
  .object({
    // 1. Ministry Profile & Leadership (Q3–Q7; Q1 and Q2 aren't asked; Q8 is the Word form's Version)
    leader: text,
    deputy: text,
    email: text,
    phone: text,
    datePrepared: isoDate,
    version: text,
    // 2. Ministry Purpose & 2027 Outcomes (Q9–Q15)
    serves: text,
    growth: text,
    growthProgress: text,
    provision: text,
    provisionStewardship: text,
    impact: text,
    impactMeasure: text,
    // 3. Top Three Ministry Goals (Q16–Q24)
    goal1: goalSchema,
    goal2: goalSchema,
    goal3: goalSchema,
    // 4. Monthly Theme Alignment (Q25–Q38)
    january: text,
    february: text,
    march: text,
    april: text,
    may: text,
    june: text,
    july: text,
    august: text,
    september: text,
    october: text,
    november: text,
    december: text,
    crossMinistrySupport: text,
    pastoralInput: text,
    // 5. Rolling Delivery Calendar (Q39–Q46)
    quarter1: quarterSchema,
    quarter2: quarterSchema,
    quarter3: quarterSchema,
    quarter4: quarterSchema,
    // 6. People, Capacity & Volunteer Needs (Q47–Q54)
    // The *Owner keys are the Word form's owner on each row of the people table.
    capacity: text,
    training: text,
    leadOwner: text,
    volunteerCount: text, // Patrick types Q48 Number/Text: leads write "8–10" or "about 12"
    volunteersNeeded: z.enum(YES_NO_UNSURE),
    volunteerNeeds: text,
    volunteersOwner: text,
    safeguarding: z.enum(SAFEGUARDING_CHOICES),
    safeguardingProcess: text,
    safeguardsOwner: text,
    coordination: text,
    coordinationOwner: text,
    // 7. Budget & Stewardship (Q55–Q59)
    spending: z.enum(SPENDING_CHOICES),
    budgetLines: z.array(budgetLineSchema),
    alternatives: text,
    // 8. Major Events & Initiatives (Q60–Q61)
    events: z.enum(YES_NO),
    eventCards: z.array(eventCardSchema),
    // 9. KCLC Experience: Welcome • Belong • Grow (Q62–Q67)
    welcome: text,
    welcomeMeasure: text,
    belong: text,
    belongMeasure: text,
    grow: text,
    growMeasure: text,
    // 10. Reporting, Accountability & Submission (Q68–Q82, Q84; Q83 is stamped at submit)
    participation: measureSchema,
    milestone: measureSchema,
    resources: measureSchema,
    otherIndicator: text,
    otherMeasure: measureSchema, // the Word form’s target, frequency and owner for Other (describe)
    risks: text,
    decisionsNeeded: text,
    supportNeeded: text,
    anythingElse: text,
    leaderName: text,
    dateSigned: text, // the Word form’s Date signed, as written; the submit stamp is separate
    confirmed: z.boolean(),
  })
  .partial();

export type PlanContent = z.infer<typeof planContentSchema>;
export type Goal = z.infer<typeof goalSchema>;
export type Quarter = z.infer<typeof quarterSchema>;
export type Measure = z.infer<typeof measureSchema>;
export type BudgetLine = z.infer<typeof budgetLineSchema>;
export type EventCard = z.infer<typeof eventCardSchema>;

// Patrick's branches (spec §16). The Word form doesn't ask the four branch
// questions, so each follow-up shows unless its branch is answered No, and is
// required only when the branch is answered as below.
/** Q49 Yes/Unsure → Q50 required. */
export const volunteersApply = (c: PlanContent) => c.volunteersNeeded === "Yes" || c.volunteersNeeded === "Unsure";
/** Q52 Yes/To be confirmed → Q53 required. */
export const safeguardingApplies = (c: PlanContent) => c.safeguarding === "Yes" || c.safeguarding === "To be confirmed";
/** Q55 Yes/TBD → Q56–Q58 required. */
export const spendingApplies = (c: PlanContent) => c.spending === "Yes" || c.spending === "TBD";
/** Q60 Yes → Q61 (event cards) required. */
export const eventsApply = (c: PlanContent) => c.events === "Yes";

/** Q49 not No → Q50 shows. */
export const volunteersShown = (c: PlanContent) => c.volunteersNeeded !== "No";
/** Q52 not No → Q53 and the safeguards owner show. */
export const safeguardingShown = (c: PlanContent) => c.safeguarding !== "No";
/** Q55 not No → Q56–Q59 show; No → Section 8. */
export const spendingShown = (c: PlanContent) => c.spending !== "No";
/** Q60 not No → Q61 shows; No → Section 9. */
export const eventsShown = (c: PlanContent) => c.events !== "No";

/** Q57, computed: the sum of the budget lines, or 0 when the budget lines are hidden. */
export function budgetTotalCents(c: PlanContent): number {
  if (!spendingShown(c)) return 0;
  return (c.budgetLines ?? []).reduce((sum, line) => sum + (line.costCents ?? 0), 0);
}
