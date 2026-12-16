// Pure builders for the calendar screens. load.ts reads rows as the signed-in
// person; the dev preview passes fixtures through the same functions.
import { type BirthdayPerson, birthdayOccurrences } from "../birthdays/dates";
import { calendarCopyFromRow, googleCalendarUrl } from "./add-to-calendar";
import { findClashes, groupClashes } from "./clashes";
import { formatTorontoRange } from "./format";
import { needsLeadTimeFlag } from "./lead-time";
import { SUPPORT_TEAM_LABELS, type EventFormFields, type FormVisibility } from "./schema";
import { themeFor } from "./themes";
import type { EventStatus, EventVisibility, SupportTeam } from "./types";
import {
  type CalendarEventRow,
  type CalendarItem,
  type GridDay,
  type Lookups,
  CHURCH_WIDE,
  PRIORITY_LABELS,
  buildItems,
  describeRepeat,
  gridWindow,
  monthGrid,
  monthLabel,
  seriesWindow,
  shiftMonth,
  toSeries,
} from "./view";
import { toLocalMs } from "./zone";

export type Option = { id: string; name: string };
export type LocationOption = Option & { bookable: boolean };
export type RawKeyDate = { date: string; label: string; is_blackout: boolean };
export type ClashSummary = { eventId: string; title: string; count: number; first: string };
/** A staff birthday on the grid: month and day only, never an event. */
export type CalendarBirthday = { key: string; date: string; title: string };

export type MonthScreen = {
  month: string;
  label: string;
  prevMonth: string;
  nextMonth: string;
  weeks: GridDay[][];
  items: CalendarItem[];
  ministries: Option[];
  locations: Option[];
  /** Blackout key dates in the grid: YYYY-MM-DD to label. */
  blackouts: Record<string, string>;
  /** Birthdays in the grid window. Kept apart from items, so filters and counts never see them. */
  birthdays: CalendarBirthday[];
  leadership: boolean;
};

export type MonthRaw = {
  events: CalendarEventRow[];
  ministries: Option[];
  locations: LocationOption[];
  keyDates: RawKeyDate[];
  /** Approved people with a shared birthday; none when the read failed. */
  birthdays?: readonly BirthdayPerson[];
  leadership: boolean;
};

export function lookupsOf(ministries: Option[], locations: LocationOption[]): Lookups {
  return {
    ministries: new Map(ministries.map((m) => [m.id, m.name])),
    locations: new Map(locations.map((l) => [l.id, { name: l.name, bookable: l.bookable }])),
  };
}

export function buildMonthScreen(raw: MonthRaw, month: string, now: Date): MonthScreen {
  const weeks = monthGrid(month, now);
  const grid = weeks.flat();
  const days = new Set(grid.map((d) => d.date));
  const blackouts = Object.fromEntries(
    raw.keyDates.filter((k) => k.is_blackout && days.has(k.date.slice(0, 10))).map((k) => [k.date.slice(0, 10), k.label]),
  );
  return {
    month,
    label: monthLabel(month),
    prevMonth: shiftMonth(month, -1),
    nextMonth: shiftMonth(month, 1),
    weeks,
    items: buildItems(raw.events, gridWindow(month), lookupsOf(raw.ministries, raw.locations), now),
    ministries: raw.ministries,
    locations: raw.locations.map(({ id, name }) => ({ id, name })),
    blackouts,
    birthdays: birthdayOccurrences(raw.birthdays ?? [], grid[0].date, grid[grid.length - 1].date).map(({ key, date, title }) => ({
      key,
      date,
      title,
    })),
    leadership: raw.leadership,
  };
}

export type QueueEntry = {
  eventId: string;
  title: string;
  when: string;
  repeat: string | null;
  ministryName: string;
  locationName: string | null;
  supportTeams: string[];
  priority: string | null;
  leadTime: boolean;
  clashes: ClashSummary[];
  /** Some repeats couldn't be checked: the approver should look by hand. */
  incomplete: boolean;
};

const teamLabels = (teams: SupportTeam[]) => teams.map((t) => SUPPORT_TEAM_LABELS[t]);

function clashSummary(row: CalendarEventRow, all: CalendarEventRow[], lookups: Lookups) {
  const series = toSeries(row, lookups);
  const window = seriesWindow(series);
  const others = all.filter((r) => r.id !== row.id).map((r) => toSeries(r, lookups));
  const check = findClashes(series, others, window);
  return {
    clashes: groupClashes(check.clashes).map((g) => ({ ...g, first: g.first.toISOString() })),
    incomplete: check.truncated,
  };
}

/** Proposed events, soonest first, each with its clashes against everything else that isn't declined. */
export function buildQueue(rows: CalendarEventRow[], lookups: Lookups, now: Date): QueueEntry[] {
  const live = rows.filter((r) => r.status !== "declined");
  return live
    .filter((r) => r.status === "proposed")
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((row) => {
      const location = row.location_id ? lookups.locations.get(row.location_id) : undefined;
      return {
        eventId: row.id,
        title: row.title,
        when: formatTorontoRange(new Date(row.starts_at), new Date(row.ends_at), row.all_day),
        repeat: describeRepeat(row.recurrence, row.recurrence_until),
        ministryName: (row.ministry_id && lookups.ministries.get(row.ministry_id)) || CHURCH_WIDE,
        locationName: location?.name ?? null,
        supportTeams: teamLabels(row.support_teams),
        priority: row.priority ? PRIORITY_LABELS[row.priority] : null,
        leadTime: needsLeadTimeFlag({ startsAt: new Date(row.starts_at), supportTeams: row.support_teams }, now),
        ...clashSummary(row, live, lookups),
      };
    });
}

export type Viewer = {
  uid: string;
  leadership: boolean;
  admin: boolean;
  /** Ministries the viewer leads. */
  leads: string[];
};

export type EventDetail = {
  id: string;
  title: string;
  when: string;
  repeat: string | null;
  theme: string | null;
  status: EventStatus;
  leadershipOnly: boolean;
  visibilityLabel: string;
  /** Confirmed and public: kclcministries.org shows it. */
  onWebsite: boolean;
  /** Only for public events. */
  publicSummary: string | null;
  ministryName: string;
  locationName: string | null;
  supportTeams: string[];
  priority: string | null;
  notes: string | null;
  ownerName: string | null;
  leadTime: boolean;
  clashes: ClashSummary[];
  incomplete: boolean;
  canApprove: boolean;
  canDecline: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** Links to copy this event into a personal calendar; null once declined. */
  addToCalendar: { googleUrl: string; icsHref: string } | null;
};

/** A stored event with the website summary, read where the form and detail need it. */
export type EventRowWithSummary = CalendarEventRow & { public_summary?: string | null };

const VISIBILITY_LABELS: Readonly<Record<EventVisibility, string>> = {
  staff: "All staff",
  leadership: "Leadership only",
  public: "Public",
};

export type DetailRaw = {
  row: EventRowWithSummary & { created_by: string | null };
  others: CalendarEventRow[];
  ownerName: string | null;
  ministries: Option[];
  locations: LocationOption[];
  /** The portal's public address, for the link back from a calendar copy. */
  siteUrl?: string;
};

/** One event, with what this viewer may do. RLS and the trigger still decide on submit. */
export function buildDetail(raw: DetailRaw, viewer: Viewer, now: Date): EventDetail {
  const { row } = raw;
  const lookups = lookupsOf(raw.ministries, raw.locations);
  const start = new Date(row.starts_at);
  const theme = themeFor(start);
  const leadsIt = row.ministry_id !== null && viewer.leads.includes(row.ministry_id);
  const live = raw.others.filter((r) => r.status !== "declined");
  return {
    id: row.id,
    title: row.title,
    when: formatTorontoRange(start, new Date(row.ends_at), row.all_day),
    repeat: describeRepeat(row.recurrence, row.recurrence_until),
    theme: theme ? `${theme.month} 2027 theme: ${theme.theme}` : null,
    status: row.status,
    leadershipOnly: row.visibility === "leadership",
    visibilityLabel: VISIBILITY_LABELS[row.visibility],
    onWebsite: row.visibility === "public" && row.status === "confirmed",
    publicSummary: row.visibility === "public" ? (row.public_summary ?? null) : null,
    ministryName: (row.ministry_id && lookups.ministries.get(row.ministry_id)) || CHURCH_WIDE,
    locationName: (row.location_id && lookups.locations.get(row.location_id)?.name) || null,
    supportTeams: teamLabels(row.support_teams),
    priority: row.priority ? PRIORITY_LABELS[row.priority] : null,
    notes: row.notes,
    ownerName: raw.ownerName,
    leadTime: row.status !== "declined" && needsLeadTimeFlag({ startsAt: start, supportTeams: row.support_teams }, now),
    ...(row.status === "declined" ? { clashes: [], incomplete: false } : clashSummary(row, [row, ...live], lookups)),
    canApprove: viewer.leadership && row.status !== "confirmed",
    canDecline: viewer.leadership && row.status !== "declined",
    canEdit: viewer.leadership || leadsIt || row.created_by === viewer.uid,
    canDelete: viewer.admin || leadsIt,
    addToCalendar:
      row.status === "declined"
        ? null
        : {
            googleUrl: googleCalendarUrl(
              calendarCopyFromRow(row, (row.location_id && lookups.locations.get(row.location_id)?.name) || null, raw.siteUrl ?? ""),
            ),
            icsHref: `/portal/calendar/${row.id}/ics`,
          },
  };
}

export type FormSetup = {
  eventId: string | null;
  ministries: Option[];
  allowChurchWide: boolean;
  allowLeadershipVisibility: boolean;
  /** Leadership: the Public option is offered. */
  allowPublic: boolean;
  /** The stored event's visibility when editing. Below leadership, a public event keeps its Public option, read-only. */
  currentVisibility: FormVisibility | null;
  locations: Option[];
  initial: EventFormFields;
  /** Shown above the form when editing a confirmed event below leadership. */
  resetsApproval: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Toronto date and time strings for a stored instant. */
function torontoParts(iso: string): { date: string; time: string } {
  const local = new Date(toLocalMs(new Date(iso)));
  return {
    date: local.toISOString().slice(0, 10),
    time: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`,
  };
}

/** Blank fields for a new event, or the stored event as Toronto wall-clock strings. */
export function initialFields(row: EventRowWithSummary | null, defaults: { locationId: string; ministryId: string }): EventFormFields {
  if (!row) {
    return {
      title: "",
      allDay: false,
      startDate: "",
      startTime: "19:00",
      endDate: "",
      endTime: "21:00",
      recurrence: "none",
      recurrenceUntil: "",
      locationId: defaults.locationId,
      ministryId: defaults.ministryId,
      priority: "",
      supportTeams: [],
      visibility: "staff",
      publicSummary: "",
      notes: "",
    };
  }
  const start = torontoParts(row.starts_at);
  // All-day ends are exclusive midnights: the last day shown is the day before.
  const end = torontoParts(row.all_day ? new Date(new Date(row.ends_at).getTime() - 1).toISOString() : row.ends_at);
  return {
    title: row.title,
    allDay: row.all_day,
    startDate: start.date,
    startTime: row.all_day ? "" : start.time,
    endDate: end.date,
    endTime: row.all_day ? "" : end.time,
    recurrence: row.recurrence,
    recurrenceUntil: row.recurrence_until ?? "",
    locationId: row.location_id ?? "",
    ministryId: row.ministry_id ?? "",
    priority: row.priority ?? "",
    supportTeams: [...row.support_teams],
    visibility: row.visibility,
    publicSummary: row.public_summary ?? "",
    notes: row.notes ?? "",
  };
}
