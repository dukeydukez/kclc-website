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
// Q69, Q72, Q75: Patrick gives no choices, so these are the builder's ruling.
export const REVIEW_FREQUENCIES = ["Weekly", "Monthly", "Quarterly", "Twice a year", "Yearly"] as const;

const text = z.string();
/** An ISO date (`2027-01-11`), or blank while a draft is half written. */
const isoDate = z.union([z.iso.date(), z.literal("")]);
const cents = z.number().int().min(0).max(MAX_CENTS);

const goalSchema = z.object({ goal: text, measure: text, targetDate: isoDate }).partial();
const quarterSchema = z.object({ milestones: text, support: z.array(z.enum(SUPPORT_TEAMS)) }).partial();
const measureSchema = z.object({ target: text, frequency: z.enum(REVIEW_FREQUENCIES), owner: text }).partial();

/** Q56–Q58 as a list: the total (Q57) is computed, and each line has its own source (Q58). */
const budgetLineSchema = z
  .object({
    item: text,
    month: z.number().int().min(1).max(12).nullable(), // 1 = January; null = no linked month
    note: text,
    costCents: cents,
    source: z.enum(FUNDING_SOURCES),
  })
  .partial();

/** Q61 as cards: Patrick's 13 companion-form fields. */
const eventCardSchema = z
  .object({
    name: text,
    theme: text,
    purpose: text,
    date: isoDate,
    owner: text,
    approvals: text,
    venue: text,
    volunteers: text,
    media: text,
    budget: text,
    followUp: text,
    measures: text,
    risks: text,
  })
  .partial();

export const planContentSchema = z
  .object({
    // 1. Ministry Profile & Leadership (Q3–Q7; Q1, Q2 and Q8 aren't asked)
    leader: text,
    deputy: text,
    email: text,
    phone: text,
    datePrepared: isoDate,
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
    capacity: text,
    volunteerCount: text, // Patrick types Q48 Number/Text: leads write "8–10" or "about 12"
    volunteersNeeded: z.enum(YES_NO_UNSURE),
    volunteerNeeds: text,
    training: text,
    safeguarding: z.enum(SAFEGUARDING_CHOICES),
    safeguardingProcess: text,
    coordination: text,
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
    risks: text,
    decisionsNeeded: text,
    supportNeeded: text,
    anythingElse: text,
    leaderName: text,
    confirmed: z.boolean(),
  })
  .partial();

export type PlanContent = z.infer<typeof planContentSchema>;
export type Goal = z.infer<typeof goalSchema>;
export type Quarter = z.infer<typeof quarterSchema>;
export type Measure = z.infer<typeof measureSchema>;
export type BudgetLine = z.infer<typeof budgetLineSchema>;
export type EventCard = z.infer<typeof eventCardSchema>;

// Patrick's branches. A branch question stays hidden until it's answered.
/** Q49 Yes/Unsure → Q50. */
export const volunteersApply = (c: PlanContent) => c.volunteersNeeded === "Yes" || c.volunteersNeeded === "Unsure";
/** Q52 Yes/To be confirmed → Q53. */
export const safeguardingApplies = (c: PlanContent) => c.safeguarding === "Yes" || c.safeguarding === "To be confirmed";
/** Q55 Yes/TBD → Q56–Q59; No → Section 8. */
export const spendingApplies = (c: PlanContent) => c.spending === "Yes" || c.spending === "TBD";
/** Q60 Yes → Q61 (event cards); No → Section 9. */
export const eventsApply = (c: PlanContent) => c.events === "Yes";

/** Q57, computed: the sum of the budget lines, or 0 when the budget lines are hidden. */
export function budgetTotalCents(c: PlanContent): number {
  if (!spendingApplies(c)) return 0;
  return (c.budgetLines ?? []).reduce((sum, line) => sum + (line.costCents ?? 0), 0);
}
