import { describe, expect, it } from "vitest";
import { eventInputFromForm, eventSchema, untilLimit } from "./schema";

const LOCATION = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const MINISTRY = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";

const valid = {
  title: "Youth games night",
  allDay: false,
  startDate: "2027-03-14",
  startTime: "19:00",
  endDate: "2027-03-14",
  endTime: "21:00",
  recurrence: "none",
  recurrenceUntil: "",
  locationId: LOCATION,
  ministryId: MINISTRY,
  priority: "",
  supportTeams: ["media"],
  visibility: "staff",
  notes: "",
};

const errorsOf = (input: unknown) => {
  const r = eventSchema.safeParse(input);
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]));
};

describe("eventSchema", () => {
  it("eventSchema rejects end before start", () => {
    const errors = errorsOf({ ...valid, endTime: "18:00" });
    expect(errors.endTime).toBe("End after the start.");
  });

  it("rejects public visibility", () => {
    expect(errorsOf({ ...valid, visibility: "public" }).visibility).toBe("Choose Staff or Leadership only.");
  });

  it("parses 7:00 PM Toronto on March 14, 2027 (spring forward) to 23:00 UTC", () => {
    const out = eventSchema.parse(valid);
    expect(out.startsAt.toISOString()).toBe("2027-03-14T23:00:00.000Z");
    expect(out.endsAt.toISOString()).toBe("2027-03-15T01:00:00.000Z");
    expect(out.priority).toBeNull();
    expect(out.notes).toBeNull();
    expect(out.recurrenceUntil).toBeNull();
  });

  it("11:30 PM on January 31, 2027 stays January 31 in Toronto", () => {
    const out = eventSchema.parse({ ...valid, startDate: "2027-01-31", startTime: "23:30", endDate: "2027-02-01", endTime: "00:30" });
    expect(out.startsAt.toISOString()).toBe("2027-02-01T04:30:00.000Z");
  });

  it("all-day runs Toronto midnight to the midnight after the last day", () => {
    const out = eventSchema.parse({ ...valid, allDay: "on", startTime: "", endTime: "", endDate: "2027-03-15" });
    expect(out.allDay).toBe(true);
    expect(out.startsAt.toISOString()).toBe("2027-03-14T05:00:00.000Z");
    expect(out.endsAt.toISOString()).toBe("2027-03-16T04:00:00.000Z");
  });

  it("an all-day end date before the start date is refused", () => {
    expect(errorsOf({ ...valid, allDay: true, endDate: "2027-03-13" }).endDate).toBe("End on or after the start date.");
  });

  it("needs a time for timed events", () => {
    expect(errorsOf({ ...valid, startTime: "" }).startTime).toBe("Enter a start time.");
  });

  it("needs recurrenceUntil when repeating, on or after the start", () => {
    expect(errorsOf({ ...valid, recurrence: "weekly" }).recurrenceUntil).toBe("Choose when the repeat ends.");
    expect(errorsOf({ ...valid, recurrence: "weekly", recurrenceUntil: "2027-03-01" }).recurrenceUntil).toBe(
      "End the repeat on or after the first date.",
    );
  });

  it("allows a repeat up to 18 months from the start date and no further", () => {
    expect(untilLimit("2027-03-14")).toBe("2028-09-14");
    expect(eventSchema.safeParse({ ...valid, recurrence: "monthly", recurrenceUntil: "2028-09-14" }).success).toBe(true);
    expect(errorsOf({ ...valid, recurrence: "monthly", recurrenceUntil: "2028-09-15" }).recurrenceUntil).toBe(
      "Repeats can run up to 18 months. End it by September 14, 2028.",
    );
  });

  it("clamps the 18-month limit to the end of a shorter month", () => {
    expect(untilLimit("2027-08-31")).toBe("2029-02-28");
  });

  it("drops recurrenceUntil for a one-off", () => {
    expect(eventSchema.parse({ ...valid, recurrenceUntil: "2027-06-01" }).recurrenceUntil).toBeNull();
  });

  it("keeps the title between 3 and 120 characters", () => {
    expect(errorsOf({ ...valid, title: "Hi" }).title).toBe("Use at least 3 characters.");
    expect(errorsOf({ ...valid, title: "x".repeat(121) }).title).toBe("Use 120 characters or fewer.");
  });

  it("accepts only the four support teams, without repeats", () => {
    expect(errorsOf({ ...valid, supportTeams: ["catering"] }).supportTeams).toBeDefined();
    expect(eventSchema.parse({ ...valid, supportTeams: ["media", "media", "events"] }).supportTeams).toEqual(["media", "events"]);
  });

  it("caps notes at 2000 characters", () => {
    expect(errorsOf({ ...valid, notes: "x".repeat(2001) }).notes).toBe("Use 2000 characters or fewer.");
  });

  it("church-wide (blank ministry) parses to null", () => {
    expect(eventSchema.parse({ ...valid, ministryId: "" }).ministryId).toBeNull();
  });

  it("needs a location", () => {
    expect(errorsOf({ ...valid, locationId: "" }).locationId).toBe("Choose a location.");
  });

  it("refuses an impossible date", () => {
    expect(errorsOf({ ...valid, startDate: "2027-02-30" }).startDate).toBe("Enter a real date.");
  });
});

describe("eventInputFromForm", () => {
  it("reads every field, ticked support teams and the all-day box", () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ ...valid, supportTeams: undefined, allDay: undefined })) {
      if (typeof v === "string") fd.set(k, v);
    }
    fd.append("supportTeams", "media");
    fd.append("supportTeams", "events");
    fd.set("allDay", "on");
    const input = eventInputFromForm(fd);
    expect(input.supportTeams).toEqual(["media", "events"]);
    expect(input.allDay).toBe(true);
    expect(input.title).toBe("Youth games night");
  });
});
