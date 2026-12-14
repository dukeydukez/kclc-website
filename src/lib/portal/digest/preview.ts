// The admin digest page's view of this week: the email as the viewer gets it
// (or as staff get it), and which send control to show. Pure; the page loads
// the data with the service role and passes it in.
import type { PortalEmail } from "../email/templates";
import { type DigestData, type DigestRecipient, buildDigest } from "./build";
import { formatWeekStart } from "./week";

export type DigestRunSummary = { finished: boolean; finishedAt: string | null; sent: number; failed: number; skipped: number };

export type DigestControl =
  | { kind: "off" }
  | ({ kind: "done" } & DigestRunSummary)
  | { kind: "needs-aal2" }
  /** `unfinished`: a run claimed this week and never finished, so some people may already have it. */
  | { kind: "send"; count: number; unfinished: boolean };

export type DigestPageModel = {
  weekStart: string;
  /** "March 15, 2027". */
  weekLabel: string;
  asStaff: boolean;
  /** Null when this view of the week is empty (nobody in it would get an email). */
  email: PortalEmail | null;
  /** Test mode's one address, or null. */
  testTo: string | null;
  control: DigestControl;
};

export type DigestPageInput = {
  data: DigestData;
  people: DigestRecipient[];
  viewerName: string;
  asStaff: boolean;
  enabled: boolean;
  onlyTo: string | null;
  aal2: boolean;
  run: DigestRunSummary | null;
  siteUrl: string;
};

/** "1 person", "12 people". */
export const peopleCount = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

function control(i: DigestPageInput): DigestControl {
  if (!i.enabled) return { kind: "off" };
  if (i.run?.finished) return { kind: "done", ...i.run };
  if (!i.aal2) return { kind: "needs-aal2" };
  const count = i.onlyTo ? 1 : i.people.filter((p) => buildDigest(i.data, p, i.siteUrl) !== null).length;
  return { kind: "send", count, unfinished: i.run !== null && !i.run.finished };
}

export function digestPageModel(i: DigestPageInput): DigestPageModel {
  const viewer: DigestRecipient = { email: "", name: i.viewerName, leadership: !i.asStaff };
  return {
    weekStart: i.data.weekStart,
    weekLabel: formatWeekStart(i.data.weekStart),
    asStaff: i.asStaff,
    email: buildDigest(i.data, viewer, i.siteUrl),
    testTo: i.onlyTo,
    control: control(i),
  };
}
