// Shared calendar shapes for the pure calendar logic (no I/O).
import type {
  EventRecurrence,
  EventStatus,
  EventVisibility,
  SupportTeam,
} from "../database.aliases";

export type { EventRecurrence, EventStatus, EventVisibility, SupportTeam };

/**
 * One row of public.events as the calendar logic needs it. All-day events are
 * stored as Toronto local midnight to Toronto local midnight (end exclusive).
 * `recurrenceUntil` is a Toronto calendar date (YYYY-MM-DD), inclusive.
 * `ministryId` is null for church-wide events created by leadership.
 */
export type EventSeries = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  recurrence: EventRecurrence;
  recurrenceUntil: string | null;
  locationBookable: boolean;
  status: EventStatus;
  visibility: EventVisibility;
  ministryId: string | null;
  supportTeams: SupportTeam[];
};

/** One dated instance of a series. */
export type Occurrence = {
  eventId: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  status: EventStatus;
  visibility: EventVisibility;
  ministryId: string | null;
};

/** An existing booking that overlaps the candidate, named for the warning. */
export type Clash = { eventId: string; title: string; startsAt: Date };

export type DateWindow = { from: Date; to: Date };

export type KeyDate = { date: string; label: string; isBlackout: boolean };
