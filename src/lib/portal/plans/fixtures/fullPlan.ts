// Test fixture: a plan with every question answered and every branch open
// (volunteers, safeguarding, spending and events all Yes).
import type { PlanContent } from "../content";

const month = (theme: string) => `${theme}: one Sunday feature, led by the team lead, date to confirm.`;

export const fullPlan: PlanContent = {
  leader: "Grace Ellis",
  deputy: "Marcus Bell",
  email: "grace@example.org",
  phone: "416-555-0100",
  datePrepared: "2027-01-04",

  serves: "We serve families with young children and help them grow in faith together.",
  growth: "Monthly family devotion nights.",
  growthProgress: "Attendance at devotion nights.",
  provision: "Shared supplies with the youth team.",
  provisionStewardship: "Spending stays within the approved budget.",
  impact: "Two community outreach days.",
  impactMeasure: "New families who return within a month.",

  goal1: { goal: "Launch devotion nights", measure: "Ten nights held", targetDate: "2027-12-15" },
  goal2: { goal: "Train six new volunteers", measure: "Six trained", targetDate: "2027-06-30" },
  goal3: { goal: "Two outreach days", measure: "Two held", targetDate: "2027-09-30" },

  january: month("Consecration"),
  february: month("Love & Missions"),
  march: month("Life Management"),
  april: month("Relationship"),
  may: month("Health"),
  june: month("Evangelism"),
  july: month("Faith"),
  august: month("Family"),
  september: month("Outreach"),
  october: month("Leadership"),
  november: month("Worship"),
  december: month("Prophetic"),
  crossMinistrySupport: "Media for photos at outreach days.",
  pastoralInput: "Devotion night topics.",

  quarter1: { milestones: "Plan devotion nights by Feb 1.", support: ["Media"] },
  quarter2: { milestones: "Volunteer training in May.", support: ["Administration"] },
  quarter3: { milestones: "Outreach day in August.", support: ["Operations", "Events"] },
  quarter4: { milestones: "Year review in December.", support: ["No additional support required"] },

  capacity: "Four leaders, stretched in the summer.",
  volunteerCount: "about 12",
  volunteersNeeded: "Yes",
  volunteerNeeds: "Six more, trained by May.",
  training: "First aid refresh.",
  safeguarding: "Yes",
  safeguardingProcess: "Two adults in every room, checks renewed yearly.",
  coordination: "Share the hall calendar with Events.",

  spending: "Yes",
  budgetLines: [
    { item: "Outreach supplies", month: 8, note: "Outreach day", costCents: 120050, source: "KCLC budget" },
    { item: "Training lunch", month: null, note: "", costCents: 15000, source: "Fundraising" },
  ],
  alternatives: "Borrow tables from the youth team.",

  events: "Yes",
  eventCards: [
    {
      name: "Summer outreach day",
      theme: "Manifest Impact",
      purpose: "Meet families in the neighbourhood.",
      date: "2027-08-14",
      owner: "Grace Ellis, Events",
      approvals: "Pastor",
      venue: "Church parking lot, tents",
      volunteers: "Eight volunteers, safeguarding lead on site",
      media: "Social posts two weeks before",
      budget: "$1,200.50 from the KCLC budget",
      followUp: "Cards collected, calls within a week",
      measures: "Thirty families attend",
      risks: "Rain date the next Saturday",
    },
  ],

  welcome: "Greeters at every door.",
  welcomeMeasure: "Guest cards returned.",
  belong: "Small groups after service.",
  belongMeasure: "Repeat attendance.",
  grow: "Serving pathway for parents.",
  growMeasure: "Parents who join a team.",

  participation: { target: "40 families a month", frequency: "Monthly", owner: "Grace Ellis" },
  milestone: { target: "Devotion nights launched", frequency: "Quarterly", owner: "Marcus Bell" },
  resources: { target: "Stay within budget", frequency: "Quarterly", owner: "Grace Ellis" },
  otherIndicator: "Volunteer retention",
  risks: "Volunteer burnout in the summer.",
  decisionsNeeded: "Approval for the outreach day.",
  supportNeeded: "Operations for the tents.",
  anythingElse: "Thank you.",
  leaderName: "Grace Ellis",
  confirmed: true,
};
