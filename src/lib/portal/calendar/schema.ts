// Validation for the event form. Dates and times are Toronto wall-clock
// readings, parsed to UTC instants here so the database stores timestamptz.
import { z } from "zod";
import { DAY_MS, fromLocalMs, localDateString } from "./zone";

export const SUPPORT_TEAMS = ["operations", "events", "media", "administration"] as const;
export const SUPPORT_TEAM_LABELS: Readonly<Record<(typeof SUPPORT_TEAMS)[number], string>> = {
  operations: "Operations",
  events: "Events",
  media: "Media",
  administration: "Administration",
};
/** Every visibility the form can send. Only leadership may choose `public` (see eventSchemaFor). */
export const FORM_VISIBILITIES = ["staff", "leadership", "public"] as const;
export type FormVisibility = (typeof FORM_VISIBILITIES)[number];
export const RECURRENCES = ["none", "weekly", "monthly"] as const;
export const PRIORITIES = ["growth", "provision", "impact"] as const;
export const UNTIL_MAX_MONTHS = 18;
export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const NOTES_MAX = 2000;
export const PUBLIC_SUMMARY_MAX = 500;
const STAFF_OR_LEADERSHIP = "Choose Staff or Leadership only.";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const LONG_DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A real calendar date in YYYY-MM-DD (rejects February 30). */
export function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && localDateString(ms) === value;
}

/** The last date a repeat may run to: 18 months after the start date, clamped to the month's end. */
export function untilLimit(startDate: string): string {
  const [y, m, d] = startDate.split("-").map(Number);
  const lastOfMonth = new Date(Date.UTC(y, m - 1 + UNTIL_MAX_MONTHS + 1, 0)).getUTCDate();
  return localDateString(Date.UTC(y, m - 1 + UNTIL_MAX_MONTHS, Math.min(d, lastOfMonth)));
}

const formatLongDate = (date: string) => LONG_DATE.format(new Date(`${date}T00:00:00Z`));

/** Instant of a Toronto wall-clock date and time. Gap times move to the later instant. */
const torontoInstant = (date: string, time: string) => fromLocalMs(Date.parse(`${date}T${time}:00Z`));

const nextDay = (date: string) => localDateString(Date.parse(`${date}T00:00:00Z`) + DAY_MS);

const text = (max: number, message: string) => z.string().trim().max(max, message);
const blankToNull = (v: string | undefined) => (v ? v : null);

const fields = z.object({
  title: z.string().trim().min(TITLE_MIN, `Use at least ${TITLE_MIN} characters.`).max(TITLE_MAX, `Use ${TITLE_MAX} characters or fewer.`),
  allDay: z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === "on" || v === "true"),
  startDate: z.string().trim(),
  startTime: z.string().trim().optional().default(""),
  endDate: z.string().trim(),
  endTime: z.string().trim().optional().default(""),
  recurrence: z.enum(RECURRENCES, { error: "Choose how often it repeats." }),
  recurrenceUntil: z.string().trim().optional().default(""),
  locationId: z.string().trim().min(1, "Choose a location.").pipe(z.uuid("Choose a location.")),
  ministryId: z
    .string()
    .trim()
    .optional()
    .transform(blankToNull)
    .pipe(z.uuid("Choose a ministry.").nullable()),
  priority: z
    .string()
    .trim()
    .optional()
    .transform(blankToNull)
    .pipe(z.enum(PRIORITIES, { error: "Choose a Manifest priority." }).nullable()),
  supportTeams: z
    .array(z.enum(SUPPORT_TEAMS, { error: "Choose from Operations, Events, Media or Administration." }))
    .max(SUPPORT_TEAMS.length)
    .optional()
    .default([])
    .transform((teams) => [...new Set(teams)]),
  visibility: z.enum(FORM_VISIBILITIES, { error: STAFF_OR_LEADERSHIP }),
  publicSummary: text(PUBLIC_SUMMARY_MAX, `Use ${PUBLIC_SUMMARY_MAX} characters or fewer.`).optional().transform(blankToNull),
  notes: text(NOTES_MAX, `Use ${NOTES_MAX} characters or fewer.`).optional().transform(blankToNull),
});

type Fields = z.infer<typeof fields>;
type Issue = { path: string; message: string };

function dateIssues(f: Fields): Issue[] {
  const issues: Issue[] = [];
  if (!isRealDate(f.startDate)) issues.push({ path: "startDate", message: "Enter a real date." });
  if (!isRealDate(f.endDate)) issues.push({ path: "endDate", message: "Enter a real date." });
  if (!f.allDay) {
    if (!TIME.test(f.startTime)) issues.push({ path: "startTime", message: "Enter a start time." });
    if (!TIME.test(f.endTime)) issues.push({ path: "endTime", message: "Enter an end time." });
  }
  return issues;
}

function orderIssues(f: Fields): Issue[] {
  if (f.allDay) {
    return f.endDate < f.startDate ? [{ path: "endDate", message: "End on or after the start date." }] : [];
  }
  const start = torontoInstant(f.startDate, f.startTime);
  const end = torontoInstant(f.endDate, f.endTime);
  return end.getTime() > start.getTime() ? [] : [{ path: "endTime", message: "End after the start." }];
}

function repeatIssues(f: Fields): Issue[] {
  if (f.recurrence === "none") return [];
  const until = f.recurrenceUntil;
  if (!until) return [{ path: "recurrenceUntil", message: "Choose when the repeat ends." }];
  if (!isRealDate(until)) return [{ path: "recurrenceUntil", message: "Enter a real date." }];
  if (until < f.startDate) return [{ path: "recurrenceUntil", message: "End the repeat on or after the first date." }];
  const limit = untilLimit(f.startDate);
  return until > limit
    ? [{ path: "recurrenceUntil", message: `Repeats can run up to ${UNTIL_MAX_MONTHS} months. End it by ${formatLongDate(limit)}.` }]
    : [];
}

export type PublishRule = {
  /** Leadership: may choose `public`. */
  canPublish: boolean;
  /** The stored event's visibility when editing. Anyone may keep an event public that already is. */
  currentVisibility?: FormVisibility | null;
};

/**
 * The event form. Output carries UTC instants: all-day events run from Toronto
 * midnight on the first day to Toronto midnight after the last day. Below
 * leadership, `public` is refused unless the stored event is already public;
 * the database then sends a confirmed public event back to Proposed when its
 * name or summary changes. The summary is kept only for public events.
 */
export function eventSchemaFor({ canPublish, currentVisibility = null }: PublishRule) {
  const mayPublish = canPublish || currentVisibility === "public";
  return fields
    .superRefine((f, ctx) => {
      const basic = dateIssues(f);
      const refused: Issue[] = f.visibility === "public" && !mayPublish ? [{ path: "visibility", message: STAFF_OR_LEADERSHIP }] : [];
      const issues = [...(basic.length > 0 ? basic : [...orderIssues(f), ...repeatIssues(f)]), ...refused];
      for (const i of issues) ctx.addIssue({ code: "custom", path: [i.path], message: i.message });
    })
    .transform((f) => ({
      title: f.title,
      allDay: f.allDay,
      startsAt: f.allDay ? torontoInstant(f.startDate, "00:00") : torontoInstant(f.startDate, f.startTime),
      endsAt: f.allDay ? torontoInstant(nextDay(f.endDate), "00:00") : torontoInstant(f.endDate, f.endTime),
      recurrence: f.recurrence,
      recurrenceUntil: f.recurrence === "none" ? null : f.recurrenceUntil,
      locationId: f.locationId,
      ministryId: f.ministryId,
      priority: f.priority,
      supportTeams: f.supportTeams,
      visibility: f.visibility,
      publicSummary: f.visibility === "public" ? f.publicSummary : null,
      notes: f.notes,
    }));
}

/** The form as anyone below leadership creating an event sees it. */
export const eventSchema = eventSchemaFor({ canPublish: false });

export type EventFormInput = z.input<typeof eventSchema>;
export type EventValues = z.output<typeof eventSchema>;

/** The events columns a save writes. Status is never sent: the trigger and the approval actions own it. */
export function eventColumns(v: EventValues) {
  return {
    title: v.title,
    notes: v.notes,
    starts_at: v.startsAt.toISOString(),
    ends_at: v.endsAt.toISOString(),
    all_day: v.allDay,
    recurrence: v.recurrence,
    recurrence_until: v.recurrenceUntil,
    location_id: v.locationId,
    ministry_id: v.ministryId,
    priority: v.priority,
    support_teams: v.supportTeams,
    visibility: v.visibility,
    public_summary: v.publicSummary,
  };
}

/** Plain-string form values, as the browser sends them. */
export type EventFormFields = {
  title: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  recurrence: string;
  recurrenceUntil: string;
  locationId: string;
  ministryId: string;
  priority: string;
  supportTeams: string[];
  visibility: string;
  publicSummary: string;
  notes: string;
};

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

export function eventInputFromForm(fd: FormData): EventFormFields {
  return {
    title: str(fd, "title"),
    allDay: str(fd, "allDay") === "on" || str(fd, "allDay") === "true",
    startDate: str(fd, "startDate"),
    startTime: str(fd, "startTime"),
    endDate: str(fd, "endDate"),
    endTime: str(fd, "endTime"),
    recurrence: str(fd, "recurrence") || "none",
    recurrenceUntil: str(fd, "recurrenceUntil"),
    locationId: str(fd, "locationId"),
    ministryId: str(fd, "ministryId"),
    priority: str(fd, "priority"),
    supportTeams: fd.getAll("supportTeams").filter((v): v is string => typeof v === "string"),
    visibility: str(fd, "visibility") || "staff",
    publicSummary: str(fd, "publicSummary"),
    notes: str(fd, "notes"),
  };
}
