import { describe, expect, it } from "vitest";
import { type DigestData, type DigestEvent, type DigestRecipient, buildDigest, selectDigest } from "./build";

const SITE = "https://kclcministries.org/";
const staff: DigestRecipient = { email: "staff@example.com", name: "Odette", leadership: false };
const leader: DigestRecipient = { email: "lead@example.com", name: "Pastor Okoro", leadership: true };

function event(over: Partial<DigestEvent> = {}): DigestEvent {
  return {
    eventId: "e1",
    title: "Youth Night",
    startsAt: new Date("2027-03-19T23:00:00Z"),
    endsAt: new Date("2027-03-20T01:00:00Z"),
    allDay: false,
    status: "confirmed",
    visibility: "staff",
    ministryId: "m1",
    ministryName: "Youth",
    ...over,
  };
}

function data(over: Partial<DigestData> = {}): DigestData {
  return {
    weekStart: "2027-03-15",
    from: new Date("2027-03-15T04:00:00Z"),
    to: new Date("2027-03-22T04:00:00Z"),
    events: [],
    keyDates: [],
    updates: [],
    threads: [],
    pendingApprovals: 0,
    ...over,
  };
}

const both = (email: { html: string; text: string }) => `${email.html}\n${email.text}`;

describe("buildDigest", () => {
  it("labels a leadership-only event with no ministry as Leadership only, not Church-wide", () => {
    const d = data({ events: [event({ title: "Budget review", visibility: "leadership", ministryId: null, ministryName: null })] });
    const email = buildDigest(d, leader, SITE)!;
    expect(email.text).toContain("(Leadership only)");
    expect(email.text).not.toContain("(Church-wide)");
  });

  it("keeps Leadership only on a leadership event that belongs to a ministry", () => {
    const d = data({ events: [event({ title: "Youth leaders retreat", visibility: "leadership", ministryName: "Youth" })] });
    const email = buildDigest(d, leader, SITE)!;
    expect(email.text).toContain("(Youth · Leadership only)");
    expect(email.html).toContain('<span style="white-space:nowrap">Youth&nbsp;·</span> <span style="white-space:nowrap">Leadership only</span>');
  });

  it("hands the template label parts, not a joined string", () => {
    const d = data({ events: [event({ title: "Youth Night", visibility: "leadership", ministryName: "Arts · Media", priority: "Manifest Growth" })] });
    expect(selectDigest(d, leader)!.events[0].labels).toEqual(["Arts · Media", "Leadership only", "Manifest Growth"]);
  });

  it("carries an event's Manifest priority after its ministry", () => {
    const d = data({ events: [event({ title: "Youth Night", ministryName: "Youth", priority: "Manifest Growth" })] });
    expect(buildDigest(d, staff, SITE)!.text).toContain("(Youth · Manifest Growth)");
  });

  it("still labels a staff event with no ministry Church-wide", () => {
    const d = data({ events: [event({ title: "Staff prayer", ministryId: null, ministryName: null })] });
    expect(buildDigest(d, staff, SITE)!.text).toContain("(Church-wide)");
  });

  it("staff recipient never sees a leadership-visibility event; a leadership recipient does", () => {
    const d = data({
      events: [event({ eventId: "e1", title: "Elders Retreat", visibility: "leadership" }), event({ eventId: "e2", title: "Youth Night" })],
    });
    const forStaff = buildDigest(d, staff, SITE);
    const forLeader = buildDigest(d, leader, SITE);
    expect(forStaff).not.toBeNull();
    expect(both(forStaff!)).not.toContain("Elders Retreat");
    expect(both(forStaff!)).toContain("Youth Night");
    expect(both(forLeader!)).toContain("Elders Retreat");
    expect(both(forLeader!)).toContain("Youth Night");
  });

  it("a staff recipient sees public events", () => {
    const email = buildDigest(data({ events: [event({ title: "Community BBQ", visibility: "public" })] }), staff, SITE);
    expect(both(email!)).toContain("Community BBQ");
  });

  it("proposed and declined events are left out even if loadData returns them", () => {
    const d = data({
      events: [
        event({ eventId: "p", title: "Proposed Picnic", status: "proposed" }),
        event({ eventId: "d", title: "Declined Dance", status: "declined" }),
      ],
    });
    expect(buildDigest(d, staff, SITE)).toBeNull();
    const withOther = buildDigest({ ...d, events: [...d.events, event({ eventId: "c", title: "Confirmed Choir" })] }, leader, SITE);
    expect(both(withOther!)).toContain("Confirmed Choir");
    expect(both(withOther!)).not.toContain("Proposed Picnic");
    expect(both(withOther!)).not.toContain("Declined Dance");
  });

  it("events outside the week are left out", () => {
    const d = data({
      events: [event({ title: "Last Week", startsAt: new Date("2027-03-10T23:00:00Z"), endsAt: new Date("2027-03-11T01:00:00Z") })],
    });
    expect(buildDigest(d, staff, SITE)).toBeNull();
  });

  it("lists up to 15 events in start order, then says how many more are on the calendar", () => {
    const events = Array.from({ length: 18 }, (_, i) =>
      event({
        eventId: `e${i}`,
        title: `Gathering ${String(i).padStart(2, "0")}`,
        startsAt: new Date(Date.UTC(2027, 2, 21, 20 - i)),
        endsAt: new Date(Date.UTC(2027, 2, 21, 21 - i)),
      }),
    );
    const email = buildDigest(data({ events }), staff, SITE)!;
    expect(email.text).toContain("Gathering 17");
    expect(email.text).not.toContain("Gathering 02");
    expect(email.text.indexOf("Gathering 17")).toBeLessThan(email.text.indexOf("Gathering 16"));
    expect(email.text).toContain("and 3 more on the calendar");
    expect(email.html).toContain("and 3 more on the calendar");
  });

  it("shows key dates that fall in the week only", () => {
    const email = buildDigest(
      data({
        keyDates: [
          { date: "2027-03-14", label: "Before", isBlackout: false },
          { date: "2027-03-21", label: "Palm Sunday", isBlackout: false },
          { date: "2027-03-22", label: "After", isBlackout: true },
        ],
      }),
      staff,
      SITE,
    )!;
    expect(email.text).toContain("Palm Sunday");
    expect(email.text).toContain("March 21, 2027");
    expect(email.text).not.toContain("Before");
    expect(email.text).not.toContain("After");
  });

  it("lists updates from the last 7 days, church-wide first, up to 8", () => {
    const updates = [
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `m${i}`,
        title: `Ministry note ${i}`,
        ministryName: "Media",
        createdAt: new Date(Date.UTC(2027, 2, 14, 12 - i)),
      })),
      { id: "c1", title: "Church note", ministryName: null, createdAt: new Date("2027-03-09T12:00:00Z") },
      { id: "c2", title: "Church note newer", ministryName: null, createdAt: new Date("2027-03-12T12:00:00Z") },
      { id: "old", title: "Too old", ministryName: null, createdAt: new Date("2027-03-07T12:00:00Z") },
      { id: "m9", title: "Ministry note 9", ministryName: "Media", createdAt: new Date("2027-03-13T00:00:00Z") },
    ];
    const email = buildDigest(data({ updates }), staff, SITE)!;
    const t = email.text;
    expect(t).not.toContain("Too old");
    expect(t.indexOf("Church note newer")).toBeLessThan(t.indexOf("Church note\n"));
    expect(t.indexOf("Church note\n")).toBeLessThan(t.indexOf("Ministry note 0"));
    // 2 church-wide + 6 newest ministry notes = 8; the oldest ministry note drops.
    expect(t).toContain("Ministry note 5");
    expect(t).not.toContain("Ministry note 9");
    expect(email.html).toContain("/portal/updates#post-c1");
  });

  it("Prayer & Needs threads show only as a count; the title never appears in html or text", () => {
    const threads = [
      { id: "t1", title: "Pray for my aunt Gloria", category: "prayer" as const, createdAt: new Date("2027-03-14T12:00:00Z") },
      { id: "t2", title: "Healing for Brother James", category: "prayer" as const, createdAt: new Date("2027-03-13T12:00:00Z") },
      { id: "t3", title: "Projector bulb ideas", category: "ideas" as const, createdAt: new Date("2027-03-12T12:00:00Z") },
    ];
    for (const r of [staff, leader]) {
      const email = buildDigest(data({ threads }), r, SITE)!;
      expect(both(email)).not.toContain("Gloria");
      expect(both(email)).not.toContain("Brother James");
      expect(both(email)).not.toContain("/portal/forum/t1");
      expect(both(email)).not.toContain("/portal/forum/t2");
      expect(email.text).toContain("2 new prayer requests in the forum");
      expect(email.html).toContain("2 new prayer requests in the forum");
      expect(email.text).toContain("Projector bulb ideas");
      expect(email.html).toContain("/portal/forum/t3");
    }
  });

  it("one prayer thread reads as a single request", () => {
    const email = buildDigest(
      data({ threads: [{ id: "t1", title: "Private", category: "prayer", createdAt: new Date("2027-03-14T12:00:00Z") }] }),
      staff,
      SITE,
    )!;
    expect(email.text).toContain("1 new prayer request in the forum");
    expect(email.text).not.toContain("Private");
  });

  it("lists up to 6 new threads from the last 7 days, newest first", () => {
    const threads = Array.from({ length: 8 }, (_, i) => ({
      id: `t${i}`,
      title: `Topic ${i}`,
      category: "general" as const,
      createdAt: new Date(Date.UTC(2027, 2, 14, 20 - i)),
    }));
    const old = { id: "old", title: "Stale topic", category: "help" as const, createdAt: new Date("2027-03-01T12:00:00Z") };
    const email = buildDigest(data({ threads: [...threads, old] }), staff, SITE)!;
    expect(email.text).toContain("Topic 5");
    expect(email.text).not.toContain("Topic 6");
    expect(email.text).not.toContain("Stale topic");
    expect(email.text.indexOf("Topic 0")).toBeLessThan(email.text.indexOf("Topic 1"));
  });

  it("returns null for an empty week; leadership with 1 waiting event still gets one", () => {
    expect(buildDigest(data(), staff, SITE)).toBeNull();
    expect(buildDigest(data(), leader, SITE)).toBeNull();
    const waiting = data({ pendingApprovals: 1 });
    expect(buildDigest(waiting, staff, SITE)).toBeNull();
    const email = buildDigest(waiting, leader, SITE)!;
    expect(email.text).toContain("1 event waiting for approval");
    expect(email.html).toContain("1 event waiting for approval");
  });

  it("shows the waiting count only to leadership, and in the plural past one", () => {
    const d = data({ pendingApprovals: 3, events: [event()] });
    expect(both(buildDigest(d, staff, SITE)!)).not.toContain("waiting for approval");
    expect(buildDigest(d, leader, SITE)!.text).toContain("3 events waiting for approval");
  });

  it("carries the month’s theme line", () => {
    const email = buildDigest(data({ events: [event()] }), staff, SITE)!;
    expect(email.text).toContain("Life Management");
    expect(email.html).toContain("Life&nbsp;Management");
  });

  it("subject carries the full date of the week’s Monday", () => {
    const email = buildDigest(data({ events: [event()] }), staff, SITE)!;
    expect(email.subject).toBe("This week at Kingsway: March 15, 2027");
  });

  it("escapes HTML in event, update and thread titles", () => {
    const d = data({
      events: [event({ title: `<script>alert("e")</script>`, ministryName: "A & B" })],
      updates: [{ id: "u1", title: `<img src=x onerror=1>`, ministryName: null, createdAt: new Date("2027-03-14T12:00:00Z") }],
      threads: [{ id: "t1", title: `<b onclick="x">hi</b>`, category: "general", createdAt: new Date("2027-03-14T12:00:00Z") }],
    });
    const email = buildDigest(d, { ...staff, name: `<i>Odette</i>` }, SITE)!;
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;alert(&quot;e&quot;)&lt;/script&gt;");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).toContain("&lt;img src=x onerror=1&gt;");
    expect(email.html).not.toContain(`<b onclick`);
    expect(email.html).toContain("&lt;b onclick=&quot;x&quot;&gt;hi&lt;/b&gt;");
    expect(email.html).toContain("A &amp; B");
    expect(email.html).not.toContain("<i>Odette</i>");
  });

  it("text part carries the /portal/account link and no em dash", () => {
    const d = data({
      events: [event()],
      keyDates: [{ date: "2027-03-21", label: "Palm Sunday", isBlackout: false }],
      updates: [{ id: "u1", title: "Note", ministryName: "Media", createdAt: new Date("2027-03-14T12:00:00Z") }],
      threads: [{ id: "t1", title: "Topic", category: "general", createdAt: new Date("2027-03-14T12:00:00Z") }],
      pendingApprovals: 2,
    });
    const email = buildDigest(d, leader, SITE)!;
    expect(email.text).toContain("https://kclcministries.org/portal/account");
    expect(email.text).toContain("You get this because the weekly digest is on for your account.");
    expect(email.html).toContain("You get this because the weekly digest is on for your account.");
    expect(email.html).toContain(`href="https://kclcministries.org/portal/account"`);
    expect(both(email)).not.toContain("\u2014");
    expect(email.subject).not.toContain("\u2014");
  });
});
