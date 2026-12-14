// Fixture data for the dev-only digest preview: the week of March 15, 2027,
// with a leadership-only event, a long key date label, updates and forum
// threads (one Prayer & Needs, counted but never named). The cast matches the
// other previews: Keisha is the viewer, Marcus and Samuel are on staff.
import type { DigestData, DigestRecipient } from "@/lib/portal/digest/build";
import { type DigestPageModel, digestPageModel } from "@/lib/portal/digest/preview";
import { PREVIEW_VIEWER } from "../../viewer";

/** test-unfinished: test mode with an unfinished run, the two notices together. */
export type DigestPreviewState = "send" | "off" | "done" | "unfinished" | "aal1" | "test" | "test-unfinished" | "empty";

const SITE = "https://kclcministries.org";
const week = { weekStart: "2027-03-15", from: new Date("2027-03-15T04:00:00Z"), to: new Date("2027-03-22T04:00:00Z") };

const DATA: DigestData = {
  ...week,
  events: [
    {
      eventId: "e-prayer",
      title: "Leaders’ prayer breakfast",
      startsAt: new Date("2027-03-17T11:00:00Z"),
      endsAt: new Date("2027-03-17T12:30:00Z"),
      allDay: false,
      status: "confirmed",
      visibility: "leadership",
      ministryId: null,
      ministryName: null,
    },
    {
      eventId: "e-youth",
      title: "Youth worship night",
      startsAt: new Date("2027-03-19T23:00:00Z"),
      endsAt: new Date("2027-03-20T01:30:00Z"),
      allDay: false,
      status: "confirmed",
      visibility: "staff",
      ministryId: "youth",
      ministryName: "Youth",
      priority: "Manifest Growth",
    },
  ],
  keyDates: [{ date: "2027-03-21", label: "Joint ministry leaders and volunteers planning retreat at the camp", isBlackout: true }],
  updates: [
    { id: "u-easter", title: "Easter schedule is up", ministryName: null, createdAt: new Date("2027-03-12T15:00:00Z") },
    { id: "u-youth", title: "Youth camp forms due", ministryName: "Youth", createdAt: new Date("2027-03-11T15:00:00Z") },
  ],
  threads: [
    { id: "t-photo", title: "Photo wall ideas for the foyer", category: "ideas", createdAt: new Date("2027-03-13T15:00:00Z") },
    { id: "t-prayer", title: "Prayer for the Osei family", category: "prayer", createdAt: new Date("2027-03-14T15:00:00Z") },
  ],
  pendingApprovals: 2,
};

const PEOPLE: DigestRecipient[] = [
  { email: "keisha@example.org", name: PREVIEW_VIEWER.fullName, leadership: true },
  { email: "marcus@example.org", name: "Marcus Reid", leadership: true },
  { email: "samuel@example.org", name: "Samuel Osei", leadership: false },
];

const EMPTY: DigestData = { ...DATA, events: DATA.events.filter((e) => e.visibility === "leadership"), keyDates: [], updates: [], threads: [], pendingApprovals: 0 };

export function previewDigest(state: DigestPreviewState, asStaff: boolean): DigestPageModel {
  return digestPageModel({
    data: state === "empty" ? EMPTY : DATA,
    people: PEOPLE,
    viewerName: PREVIEW_VIEWER.fullName,
    asStaff,
    enabled: state !== "off",
    onlyTo: state === "test" || state === "test-unfinished" ? "dwayne@example.org" : null,
    aal2: state !== "aal1",
    run:
      state === "done"
        ? { finished: true, finishedAt: "2027-03-15T11:00:24Z", sent: 41, failed: 0, skipped: 6 }
        : state === "unfinished" || state === "test-unfinished"
          ? { finished: false, finishedAt: null, sent: 0, failed: 0, skipped: 0 }
          : null,
    siteUrl: SITE,
  });
}
