import { describe, expect, it } from "vitest";
import { type OffboardSummary, BY_HAND, checklistItems, parseOffboardSummary } from "./offboard-checklist";

const YOUTH = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WORSHIP = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EASTER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PICNIC = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const GRACE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const raw = {
  successor: GRACE,
  memberships_removed: [
    { ministry_id: YOUTH, role: "lead" },
    { ministry_id: WORSHIP, role: "team" },
  ],
  ministries_without_lead: [YOUTH],
  events_reassigned: [PICNIC],
  events_unowned: [EASTER],
  already_suspended: false,
};

const names = {
  ministries: { [YOUTH]: "Youth", [WORSHIP]: "Worship" },
  events: { [EASTER]: "Easter rehearsal", [PICNIC]: "Church picnic" },
  successor: "Grace Thompson",
};

const empty: OffboardSummary = {
  successorId: null,
  membershipsRemoved: [],
  ministriesWithoutLead: [],
  eventsReassigned: [],
  eventsUnowned: [],
  alreadySuspended: false,
};

describe("parseOffboardSummary", () => {
  it("reads the audit detail into camelCase", () => {
    expect(parseOffboardSummary(raw)).toEqual({
      successorId: GRACE,
      membershipsRemoved: [
        { ministryId: YOUTH, role: "lead" },
        { ministryId: WORSHIP, role: "team" },
      ],
      ministriesWithoutLead: [YOUTH],
      eventsReassigned: [PICNIC],
      eventsUnowned: [EASTER],
      alreadySuspended: false,
    });
  });

  it("accepts a null successor", () => {
    expect(parseOffboardSummary({ ...raw, successor: null })?.successorId).toBeNull();
  });

  it.each([
    ["null", null],
    ["a string", "profile.offboard"],
    ["an array", []],
    ["a missing key", { ...raw, events_unowned: undefined }],
    ["a bad role", { ...raw, memberships_removed: [{ ministry_id: YOUTH, role: "owner" }] }],
    ["a non-uuid id", { ...raw, events_reassigned: ["not-an-id"] }],
    ["a string boolean", { ...raw, already_suspended: "false" }],
  ])("rejects malformed audit detail: %s", (_name, value) => {
    expect(parseOffboardSummary(value)).toBeNull();
  });
});

describe("checklistItems", () => {
  it("lists the four by-hand items, the under-way event check, one item per ministry without a lead and one per unowned event, with no em dash", () => {
    const summary = parseOffboardSummary(raw);
    if (!summary) throw new Error("fixture should parse");
    const { done, toDo } = checklistItems(summary, names);

    expect(toDo.map((t) => t.text)).toEqual([
      "Collect any church keys, fobs or access cards.",
      "Change any shared passwords they knew, and remove them from shared accounts.",
      "Remove them from staff group chats and email lists.",
      "Pass on anything they were working on to their ministry’s team.",
      "Check any event they’re running today. Events already under way stay in their name.",
      "Choose a new lead for Youth",
      "Give an owner to Easter rehearsal",
    ]);
    expect(toDo.find((t) => t.text === "Choose a new lead for Youth")?.href).toBe(`/portal/admin/ministries#ministry-${YOUTH}`);
    expect(toDo.find((t) => t.text === "Give an owner to Easter rehearsal")?.href).toBe(`/portal/calendar/${EASTER}`);
    expect(BY_HAND).toHaveLength(5);

    expect(done).toEqual([
      "Their account is suspended.",
      "Removed from Youth (lead) and Worship.",
      "1 upcoming event moved to Grace Thompson.",
    ]);
    const all = [...done, ...toDo.map((t) => t.text)].join("\n");
    expect(all).not.toMatch(/\u2014/);
  });

  it("says a second run found them already suspended", () => {
    expect(checklistItems({ ...empty, alreadySuspended: true }, names).done).toEqual([
      "Their account was already suspended.",
    ]);
  });

  it("reports the sign-in block, and asks to run Offboard again when it failed", () => {
    expect(checklistItems(empty, names, { banned: true }).done).toContain("They’re blocked from signing in.");
    const failed = checklistItems(empty, names, { banned: false });
    expect(failed.toDo[0]).toEqual({ text: "We couldn’t block their sign-in. Select Offboard again to retry." });
    expect(failed.done).not.toContain("They’re blocked from signing in.");
  });

  it("treats an unknown sign-in block like a failed one: retry, and say it may not be blocked yet", () => {
    const unknown = checklistItems(empty, names, { banned: null });
    expect(unknown.toDo[0]).toEqual({
      text: "Their sign-in may not be blocked yet. Select Offboard again to make sure.",
    });
    expect(unknown.done).not.toContain("They’re blocked from signing in.");
    expect(checklistItems(empty, names).toDo[0].text).toBe("Collect any church keys, fobs or access cards.");
  });

  it("falls back to a plain label when a ministry or event has no name", () => {
    const { toDo } = checklistItems(
      { ...empty, ministriesWithoutLead: [YOUTH], eventsUnowned: [EASTER] },
      { ministries: {}, events: {} },
    );
    expect(toDo.map((t) => t.text)).toContain("Choose a new lead for a ministry");
    expect(toDo.map((t) => t.text)).toContain("Give an owner to an event");
  });

  it("counts several moved events and lists three or more ministries with commas", () => {
    const third = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const { done } = checklistItems(
      {
        ...empty,
        successorId: GRACE,
        membershipsRemoved: [
          { ministryId: YOUTH, role: "team" },
          { ministryId: WORSHIP, role: "team" },
          { ministryId: third, role: "lead" },
        ],
        eventsReassigned: [EASTER, PICNIC],
      },
      { ...names, ministries: { ...names.ministries, [third]: "Outreach" } },
    );
    expect(done).toContain("Removed from Youth, Worship and Outreach (lead).");
    expect(done).toContain("2 upcoming events moved to Grace Thompson.");
  });
});
