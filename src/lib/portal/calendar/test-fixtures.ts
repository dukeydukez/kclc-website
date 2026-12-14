// Test-only factory for calendar series.
import type { EventSeries } from "./types";

export function series(overrides: Partial<EventSeries> = {}): EventSeries {
  return {
    id: "evt-1",
    title: "Test event",
    startsAt: new Date("2027-03-07T00:00:00Z"),
    endsAt: new Date("2027-03-07T01:00:00Z"),
    allDay: false,
    recurrence: "none",
    recurrenceUntil: null,
    locationBookable: true,
    status: "confirmed",
    visibility: "staff",
    ministryId: "min-1",
    supportTeams: [],
    ...overrides,
  };
}
