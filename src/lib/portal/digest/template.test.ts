import { describe, expect, it } from "vitest";
import { type DigestView, renderDigest } from "./template";

const SITE = "https://kclcministries.org/";

function view(over: Partial<DigestView> = {}): DigestView {
  return {
    weekStart: "2027-03-15",
    name: "Marsha",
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
    const email = renderDigest(view({ name: "Marsha\r\nBcc: x@y.z" }), SITE);
    expect(email.text.startsWith("Hi Marsha")).toBe(true);
    expect(email.subject).toBe("This week at Kingsway: March 15, 2027");
  });
});
