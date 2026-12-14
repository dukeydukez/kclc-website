// Fixture data for the dev-only offboard preview: before, after, and after a failed sign-in block.
import type { OffboardPageData } from "@/lib/portal/admin/offboard-load";

const ODETTE = "33333333-3333-4333-8333-333333333333";
const GRACE = "44444444-4444-4444-8444-444444444444";
const YOUTH = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WORSHIP = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EASTER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PICNIC = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

export type OffboardPreviewState = "confirm" | "done" | "retry" | "unknown" | "clear";

const before: OffboardPageData = {
  person: { id: ODETTE, fullName: "Odette Fraser", status: "approved" },
  isSelf: false,
  memberships: [
    { ministryId: YOUTH, name: "Youth", role: "lead" },
    { ministryId: WORSHIP, name: "Worship", role: "team" },
  ],
  events: [
    { id: EASTER, title: "Easter rehearsal", startsAt: "2027-03-25T23:00:00Z" },
    { id: PICNIC, title: "Church picnic", startsAt: "2027-06-19T16:00:00Z" },
  ],
  successors: [
    { id: GRACE, name: "Grace Thompson" },
    { id: "55555555-5555-4555-8555-555555555555", name: "Pastor David Clarke" },
  ],
  checklist: null,
};

const names = {
  ministries: { [YOUTH]: "Youth", [WORSHIP]: "Worship" },
  events: { [EASTER]: "Easter rehearsal", [PICNIC]: "Church picnic" },
  successor: "Grace Thompson",
};

export function previewOffboard(state: OffboardPreviewState): OffboardPageData {
  if (state === "confirm") return before;
  const after = { ...before, person: { id: ODETTE, fullName: "Odette Fraser", status: "suspended" as const }, memberships: [], events: [] };
  if (state === "clear") {
    return {
      ...after,
      checklist: {
        at: "2027-01-04T15:00:00Z",
        banned: true,
        names: { ministries: {}, events: {} },
        summary: { successorId: null, membershipsRemoved: [], ministriesWithoutLead: [], eventsReassigned: [], eventsUnowned: [], alreadySuspended: false },
      },
    };
  }
  return {
    ...after,
    checklist: {
      at: "2027-01-04T15:00:00Z",
      banned: state === "done" ? true : state === "unknown" ? null : false,
      names,
      summary: {
        successorId: GRACE,
        membershipsRemoved: [
          { ministryId: YOUTH, role: "lead" },
          { ministryId: WORSHIP, role: "team" },
        ],
        ministriesWithoutLead: [YOUTH],
        eventsReassigned: [PICNIC],
        eventsUnowned: [EASTER],
        alreadySuspended: false,
      },
    },
  };
}
