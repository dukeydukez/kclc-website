// Renders the Task 7 weekly digest (buildDigest -> renderDigest) from invented fixtures
// and writes the HTML and text to $OUT. Sends nothing: no Resend import, no network.
import fs from "node:fs";
import path from "node:path";
import { it } from "vitest";
import { type DigestData, buildDigest } from "@/lib/portal/digest/build";

const OUT = process.env.OUT ?? "/tmp/digest";
const SITE = "https://kclcministries.org/";
const at = (iso: string) => new Date(iso);
const ev = (id: string, title: string, s: string, e: string, ministryName: string | null, extra: Record<string, unknown> = {}) => ({
  eventId: id, title, startsAt: at(s), endsAt: at(e), allDay: false, status: "confirmed", visibility: "staff", ministryId: ministryName ? `m-${id}` : null, ministryName, ...extra,
});

// Week of Monday, March 15, 2027 (Toronto, EDT from March 14).
const DATA = {
  weekStart: "2027-03-15",
  from: at("2027-03-15T04:00:00Z"),
  to: at("2027-03-22T04:00:00Z"),
  events: [
    ev("e1", "Staff prayer meeting", "2027-03-16T13:00:00Z", "2027-03-16T14:00:00Z", null),
    ev("e2", "Youth worship night", "2027-03-19T22:30:00Z", "2027-03-20T01:30:00Z", "Youth", { priority: "Manifest Growth" }),
    ev("e3", "Choir rehearsal", "2027-03-18T23:00:00Z", "2027-03-19T01:00:00Z", "Worship"),
    ev("e4", "Food bank sorting shift", "2027-03-20T14:00:00Z", "2027-03-20T17:00:00Z", "Outreach"),
    ev("e5", "Leadership budget review", "2027-03-17T23:00:00Z", "2027-03-18T01:00:00Z", null, { visibility: "leadership" }),
    ev("e6", "Easter set build (proposed)", "2027-03-20T13:00:00Z", "2027-03-20T20:00:00Z", "Media", { status: "proposed" }),
  ],
  keyDates: [{ date: "2027-03-21", label: "Palm Sunday", isBlackout: true }],
  updates: [
    { id: "u1", title: "Easter weekend schedule is posted", ministryName: null, createdAt: at("2027-03-12T15:00:00Z") },
    { id: "u2", title: "Games night needs four staff on Saturday", ministryName: "Youth", createdAt: at("2027-03-11T20:00:00Z") },
    { id: "u3", title: "New sound desk training dates", ministryName: "Media", createdAt: at("2027-03-10T18:00:00Z") },
  ],
  threads: [
    { id: "t1", title: "Ideas for the Easter photo wall", category: "ideas", createdAt: at("2027-03-13T16:00:00Z") },
    { id: "t2", title: "Who has the spare projector cable?", category: "help", createdAt: at("2027-03-12T14:00:00Z") },
    { id: "t3", title: "Private request", category: "prayer", createdAt: at("2027-03-12T12:00:00Z") },
    { id: "t4", title: "Private request two", category: "prayer", createdAt: at("2027-03-11T12:00:00Z") },
  ],
  pendingApprovals: 3,
} as unknown as DigestData;

it("renders the digest fixtures", () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [slug, recipient] of [
    ["staff", { email: "odette.fraser@example.test", name: "Odette", leadership: false }],
    ["leadership", { email: "keisha.campbell-richards@example.test", name: "Keisha", leadership: true }],
  ] as const) {
    const email = buildDigest(DATA, recipient, SITE);
    if (!email) throw new Error(`no digest for ${slug}`);
    fs.writeFileSync(path.join(OUT, `digest-${slug}.html`), email.html);
    fs.writeFileSync(path.join(OUT, `digest-${slug}.txt`), `Subject: ${email.subject}\n\n${email.text}`);
  }
});
