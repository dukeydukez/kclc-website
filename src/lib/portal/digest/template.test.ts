import { describe, expect, it } from "vitest";
import { type DigestView, renderDigest } from "./template";

const SITE = "https://kclcministries.org/";

function view(over: Partial<DigestView> = {}): DigestView {
  return {
    weekStart: "2027-03-15",
    name: "Odette",
    events: [],
    moreEvents: 0,
    keyDates: [],
    updates: [],
    threads: [],
    prayerCount: 0,
    pendingApprovals: null,
    theme: null,
    ...over,
  };
}

describe("renderDigest", () => {
  it("leaves out sections with nothing in them", () => {
    const email = renderDigest(view({ keyDates: [{ date: "2027-03-21", label: "Palm Sunday", isBlackout: true }] }), SITE);
    expect(email.text).toContain("Key dates");
    expect(email.text).toContain("Sunday, March 21, 2027: Palm Sunday (blackout)");
    expect(email.text).not.toContain("The week ahead");
    expect(email.text).not.toContain("New in the forum");
    expect(email.text).not.toContain("Updates");
    expect(email.html).not.toContain("The week ahead");
  });

  it("shows the theme verse with (KJV) when there is one", () => {
    const email = renderDigest(
      view({ theme: { month: "March", theme: "Life Management", verse: { text: "Teach us to number our days", ref: "Psalm 90:12" } } }),
      SITE,
    );
    expect(email.text).toContain("March theme: Life Management");
    expect(email.text).toContain("Teach us to number our days (Psalm 90:12, KJV)");
    expect(email.html).toContain("(Psalm 90:12, KJV)");
  });

  it("links the prayer count to the Prayer & Needs list, not to a thread", () => {
    const email = renderDigest(view({ prayerCount: 3 }), SITE);
    expect(email.text).toContain("3 new prayer requests in the forum");
    expect(email.html).toContain("https://kclcministries.org/portal/forum?category=prayer-and-needs");
  });

  it("greets the person by name and keeps new lines out of the subject", () => {
    const email = renderDigest(view({ name: "Odette\r\nBcc: x@y.z" }), SITE);
    expect(email.text.startsWith("Hi Odette")).toBe(true);
    expect(email.subject).toBe("This week at Kingsway: March 15, 2027");
  });

  it("makes the standalone summary links 44px tap targets", () => {
    const email = renderDigest(view({ prayerCount: 2, pendingApprovals: 3, moreEvents: 4, events: [{ eventId: "e1", title: "Youth night", when: "Friday", ministry: "Youth" }] }), SITE);
    for (const label of ["2 new prayer requests in the forum", "3 events waiting for approval", "and 4 more on the calendar"]) {
      const link = email.html.match(new RegExp(`<a [^>]*style="([^"]*)"[^>]*>${label}</a>`));
      expect(link, label).not.toBeNull();
      expect(link![1]).toContain("display:inline-block");
      expect(link![1]).toContain("padding:10px 0");
    }
  });

  it("sizes every standalone link to 44px whatever its paragraph's font size", () => {
    const email = renderDigest(view({ prayerCount: 2, pendingApprovals: 3, moreEvents: 4, events: [{ eventId: "e1", title: "Youth night", when: "Friday", ministry: "Youth" }] }), SITE);
    for (const label of ["2 new prayer requests in the forum", "3 events waiting for approval", "and 4 more on the calendar"]) {
      const style = email.html.match(new RegExp(`<a [^>]*style="([^"]*)"[^>]*>${label}</a>`))![1];
      const lineHeight = Number(style.match(/line-height:(\d+)px/)?.[1] ?? Number.NaN);
      const [top, bottom] = [...style.matchAll(/padding:(\d+)px/g)].map((m) => Number(m[1])).concat([0]);
      expect(lineHeight + top + (bottom || top), label).toBeGreaterThanOrEqual(44);
    }
  });

  it("sets section headings in the portal's display serif", () => {
    const email = renderDigest(view({ prayerCount: 1 }), SITE);
    expect(email.html).toMatch(/<h2 style="[^"]*font-family:Georgia/);
  });
});
