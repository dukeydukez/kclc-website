// Fixture rows for the dev-only calendar preview, run through the same
// builders as the live pages. Monday, February 22, 2027 in Toronto; the grid
// shows March 2027, which crosses the March 14 clock change.
import type { BirthdayPerson } from "@/lib/portal/birthdays/dates";
import type { EventCheck } from "@/lib/portal/calendar/actions";
import { blackoutFieldErrors } from "@/lib/portal/calendar/errors";
import {
  type DetailRaw,
  type EventDetail,
  type FormSetup,
  type LocationOption,
  type MonthScreen,
  type QueueEntry,
  buildDetail,
  buildMonthScreen,
  buildQueue,
  lookupsOf,
} from "@/lib/portal/calendar/screen";
import type { CalendarEventRow } from "@/lib/portal/calendar/view";

export const PREVIEW_NOW = new Date("2027-02-22T15:00:00Z");
export const PREVIEW_MONTH = "2027-03";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const MINISTRIES = [
  { id: id(101), name: "Youth" },
  { id: id(102), name: "Worship" },
  { id: id(103), name: "Outreach" },
  { id: id(104), name: "Marriage and Family" },
];
const LOCATIONS: LocationOption[] = [
  { id: id(201), name: "Main sanctuary", bookable: true },
  { id: id(202), name: "Fellowship hall", bookable: true },
  { id: id(203), name: "Online", bookable: false },
];
const [YOUTH, WORSHIP, OUTREACH, FAMILY] = MINISTRIES.map((m) => m.id);
const [MAIN, HALL, ONLINE] = LOCATIONS.map((l) => l.id);

const row = (n: number, title: string, starts: string, ends: string, extra: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: id(n),
  title,
  notes: null,
  starts_at: starts,
  ends_at: ends,
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: null,
  location_id: MAIN,
  support_teams: [],
  priority: null,
  owner_id: id(900),
  ...extra,
});

const YOUTH_WORSHIP = row(7, "Youth worship night: Consecrated and Called", "2027-03-19T22:30:00Z", "2027-03-20T01:30:00Z", {
  ministry_id: YOUTH,
  status: "proposed",
  support_teams: ["media", "events"],
  priority: "growth",
  notes: "Joint night with the young adults. We’d like the media team for live audio and two cameras.",
});

const WORSHIP_REHEARSAL = row(4, "Worship team rehearsal", "2027-03-04T00:00:00Z", "2027-03-04T02:00:00Z", {
  ministry_id: WORSHIP,
  recurrence: "weekly",
  recurrence_until: "2027-04-29",
});

const EVENTS: CalendarEventRow[] = [
  row(1, "Sunday service", "2027-01-03T15:45:00Z", "2027-01-03T18:00:00Z", { recurrence: "weekly", recurrence_until: "2027-12-26", priority: "growth" }),
  row(2, "Tuesday prayer meeting", "2027-01-06T00:00:00Z", "2027-01-06T01:30:00Z", { recurrence: "weekly", recurrence_until: "2027-12-28", location_id: ONLINE }),
  row(3, "Youth Night", "2027-01-09T00:00:00Z", "2027-01-09T02:30:00Z", { recurrence: "weekly", recurrence_until: "2027-06-25", ministry_id: YOUTH }),
  WORSHIP_REHEARSAL,
  row(5, "Food bank sorting", "2027-03-06T15:00:00Z", "2027-03-06T18:00:00Z", { ministry_id: OUTREACH, location_id: HALL, priority: "impact" }),
  row(6, "Kingsway CARES grocery drive", "2027-03-06T19:00:00Z", "2027-03-06T21:00:00Z", { ministry_id: OUTREACH, location_id: HALL, status: "proposed", priority: "impact" }),
  YOUTH_WORSHIP,
  row(8, "Easter photo walk", "2027-03-10T22:00:00Z", "2027-03-11T00:00:00Z", { ministry_id: WORSHIP, status: "proposed", support_teams: ["media"], location_id: ONLINE }),
  row(9, "Leadership retreat", "2027-03-26T05:00:00Z", "2027-03-28T04:00:00Z", { all_day: true, visibility: "leadership", location_id: null }),
  row(10, "Marriage course", "2027-03-03T23:00:00Z", "2027-03-04T01:00:00Z", { ministry_id: FAMILY, location_id: HALL, recurrence: "weekly", recurrence_until: "2027-05-26", priority: "provision" }),
  row(11, "Board games social", "2027-03-12T23:00:00Z", "2027-03-13T02:00:00Z", { ministry_id: YOUTH, location_id: HALL, status: "declined" }),
  row(12, "Sound check for Sunday", "2027-03-06T22:00:00Z", "2027-03-06T23:30:00Z", { ministry_id: WORSHIP }),
];

const KEY_DATES = [
  { date: "2027-03-26", label: "Good Friday", is_blackout: true },
  { date: "2027-03-28", label: "Easter Sunday", is_blackout: true },
];

// Month and day only, as staff see them: a birthday-only Monday and a busy Saturday.
const BIRTHDAYS: BirthdayPerson[] = [
  { id: id(301), fullName: "Monique Barrett", preferredName: "Sis. Monique", month: 3, day: 15 },
  { id: id(302), fullName: "Andre Lewis", preferredName: "Bro. Andre", month: 3, day: 6 },
];

export function previewMonth(): MonthScreen {
  return buildMonthScreen(
    { events: EVENTS, ministries: MINISTRIES, locations: LOCATIONS, keyDates: KEY_DATES, birthdays: BIRTHDAYS, leadership: true },
    PREVIEW_MONTH,
    PREVIEW_NOW,
  );
}

export function previewQueue(): QueueEntry[] {
  return buildQueue(EVENTS, lookupsOf(MINISTRIES, LOCATIONS), PREVIEW_NOW);
}

/** The proposed youth night by default; `repeating` is the confirmed weekly rehearsal. */
export function previewDetail(kind: "proposed" | "repeating" = "proposed"): EventDetail {
  const chosen = kind === "repeating" ? WORSHIP_REHEARSAL : YOUTH_WORSHIP;
  const raw: DetailRaw = {
    row: { ...chosen, created_by: id(900) },
    others: EVENTS.filter((e) => e.id !== chosen.id),
    ownerName: "Jordan Clarke",
    ministries: MINISTRIES,
    locations: LOCATIONS,
    siteUrl: "https://kclcministries.org",
  };
  return buildDetail(raw, { uid: id(950), leadership: true, admin: true, leads: [] }, PREVIEW_NOW);
}

/** A lead's form by default; as leadership, Public is offered and already chosen, with its summary. */
export function previewFormSetup(filled: boolean, as: "lead" | "leadership" = "lead"): FormSetup {
  const leadership = as === "leadership";
  return {
    eventId: null,
    ministries: leadership ? MINISTRIES : [MINISTRIES[0], MINISTRIES[1]],
    allowChurchWide: leadership,
    allowLeadershipVisibility: leadership,
    allowPublic: leadership,
    currentVisibility: null,
    locations: LOCATIONS.map(({ id: lid, name }) => ({ id: lid, name })),
    resetsApproval: false,
    initial: {
      title: filled ? "Youth worship night" : "",
      allDay: false,
      startDate: filled ? "2027-03-12" : "",
      startTime: filled ? "18:30" : "19:00",
      endDate: filled ? "2027-03-12" : "",
      endTime: filled ? "21:30" : "21:00",
      recurrence: filled ? "weekly" : "none",
      recurrenceUntil: filled ? "2027-04-02" : "",
      locationId: MAIN,
      ministryId: YOUTH,
      priority: filled ? "growth" : "",
      supportTeams: filled ? ["media", "events"] : [],
      visibility: leadership ? "public" : "staff",
      publicSummary: leadership ? "Worship, games and a short talk for youth aged 12 to 18. Everyone is welcome." : "",
      notes: "",
    },
  };
}

/** What checkEvent returns for the filled form: four Friday clashes, short notice, Good Friday. */
export const PREVIEW_WARNINGS: { check: EventCheck } = {
  check: {
    clashes: [],
    groups: [{ eventId: id(3), title: "Youth Night", count: 4, first: "2027-03-12T23:30:00Z" }],
    leadTime: true,
    incomplete: false,
    blackout: blackoutFieldErrors([{ date: "2027-03-26", label: "Good Friday" }], "2027-03-12"),
  },
};
