// Fixture data for the dev-only offboard preview: before, after, and after a failed sign-in block.
// The cast and roles match the directory preview: Jordan Clarke leads Media and
// is on the Youth team; the successors are Marcus Reid (Executive Pastor) and
// Samuel Osei (Worship Leader).
import { PREVIEW_AVATARS } from "@/app/portal/preview/fixtures";
import type { OffboardPageData } from "@/lib/portal/admin/offboard-load";

const JORDAN = "33333333-3333-4333-8333-333333333333";
const MARCUS = "44444444-4444-4444-8444-444444444444";
const SAMUEL = "55555555-5555-4555-8555-555555555555";
const MEDIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const YOUTH = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EASTER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PICNIC = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

export type OffboardPreviewState = "confirm" | "done" | "retry" | "unknown" | "clear";

const before: OffboardPageData = {
  person: { id: JORDAN, fullName: "Jordan Clarke", status: "approved", avatarUrl: PREVIEW_AVATARS.weave },
  isSelf: false,
  memberships: [
    { ministryId: MEDIA, name: "Media", role: "lead" },
    { ministryId: YOUTH, name: "Youth", role: "team" },
  ],
  events: [
    { id: EASTER, title: "Easter rehearsal", startsAt: "2027-03-25T23:00:00Z" },
    { id: PICNIC, title: "Church picnic", startsAt: "2027-06-19T16:00:00Z" },
  ],
  successors: [
    { id: MARCUS, name: "Marcus Reid" },
    { id: SAMUEL, name: "Samuel Osei" },
  ],
  checklist: null,
};

const names = {
  ministries: { [MEDIA]: "Media", [YOUTH]: "Youth" },
  events: { [EASTER]: "Easter rehearsal", [PICNIC]: "Church picnic" },
  successor: "Marcus Reid",
};

export function previewOffboard(state: OffboardPreviewState): OffboardPageData {
  if (state === "confirm") return before;
  const after = { ...before, person: { id: JORDAN, fullName: "Jordan Clarke", status: "suspended" as const, avatarUrl: null }, memberships: [], events: [] };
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
        successorId: MARCUS,
        membershipsRemoved: [
          { ministryId: MEDIA, role: "lead" },
          { ministryId: YOUTH, role: "team" },
        ],
        ministriesWithoutLead: [MEDIA],
        eventsReassigned: [PICNIC],
        eventsUnowned: [EASTER],
        alreadySuspended: false,
      },
    },
  };
}
