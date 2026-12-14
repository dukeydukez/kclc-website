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
    expect(email.text).toContain("Teach us to number our days\nPsalm 90:12 (KJV)");
    expect(email.html).toContain("</em><br>Psalm 90:12 (KJV)</p>");
    expect(email.html + email.text).not.toContain(", KJV");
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

  it("greets the person by the first word of their name", () => {
    const email = renderDigest(view({ name: "Keisha Campbell-Richards" }), SITE);
    expect(email.text.startsWith("Hi Keisha,\n")).toBe(true);
    expect(email.html).toContain("Hi Keisha,</p>");
    expect(email.html + email.text).not.toContain("Campbell-Richards");
  });

  it("falls back to \"Hi there,\" when the name is blank", () => {
    for (const name of ["", "   ", "\r\n"]) {
      const email = renderDigest(view({ name }), SITE);
      expect(email.text.startsWith("Hi there,\n"), JSON.stringify(name)).toBe(true);
      expect(email.html).toContain("Hi there,</p>");
    }
  });

  const HONORIFICS = ["Pastor", "Rev", "Reverend", "Elder", "Deacon", "Deaconess", "Minister", "Bishop", "Apostle", "Evangelist", "Dr", "Mr", "Mrs", "Ms", "Miss", "Sister", "Brother", "Sis", "Bro"];
  const greeting = (name: string) => renderDigest(view({ name }), SITE).text.split("\n")[0];

  it("skips a leading honorific, with or without a dot, when a name follows it", () => {
    for (const h of HONORIFICS) {
      expect(greeting(`${h} Marcus Reid`), h).toBe("Hi Marcus,");
      expect(greeting(`${h}. Marcus Reid`), `${h}.`).toBe("Hi Marcus,");
      expect(greeting(`${h.toLowerCase()} Marcus`), h.toLowerCase()).toBe("Hi Marcus,");
    }
  });

  it("keeps an honorific that is the whole name, and a name that only starts like one", () => {
    expect(greeting("Pastor")).toBe("Hi Pastor,");
    expect(greeting("Dr.")).toBe("Hi Dr.,");
    expect(greeting("Bishop Pastor")).toBe("Hi Pastor,");
    expect(greeting("Missy Chen")).toBe("Hi Missy,");
    expect(greeting("Bronwen Ellis")).toBe("Hi Bronwen,");
    expect(greeting("Drew Adams")).toBe("Hi Drew,");
  });

  it("says \"Hi there,\" when the first word ends in a comma, such as \"Smith, Keisha\"", () => {
    expect(greeting("Smith, Keisha")).toBe("Hi there,");
    expect(greeting("Pastor Reid, Marcus")).toBe("Hi there,");
  });

  it("strips invisible format characters before reading the name", () => {
    expect(greeting("\u200B")).toBe("Hi there,");
    expect(greeting("\u200BKeisha\u200D Campbell")).toBe("Hi Keisha,");
    expect(greeting("\uFEFFPastor\u2060 Marcus")).toBe("Hi Marcus,");
    expect(renderDigest(view({ name: "Ke\u00ADisha" }), SITE).html).toContain("Hi Keisha,</p>");
  });

  it("escapes the greeting in the HTML", () => {
    const tagged = renderDigest(view({ name: "<b>Ann</b> Lee" }), SITE);
    expect(tagged.html).toContain("Hi &lt;b&gt;Ann&lt;/b&gt;,</p>");
    expect(tagged.html).not.toContain("<b>Ann");
    const apostrophe = renderDigest(view({ name: "D'Arcy O'Neil" }), SITE);
    expect(apostrophe.html).toContain("Hi D&#39;Arcy,</p>");
    expect(apostrophe.text.startsWith("Hi D'Arcy,\n")).toBe(true);
  });

  it("joins a theme's last two words after escaping, never double-escaping the no-break space", () => {
    const email = renderDigest(view({ theme: { month: "April", theme: "Rest & Renewal" } }), SITE);
    expect(email.html).toContain(">April theme: Rest &amp;&nbsp;Renewal</p>");
    expect(email.html).not.toContain("&amp;nbsp;");
    expect(email.text).toContain("April theme: Rest & Renewal");
  });

  it("still joins the last two words when the theme has trailing space", () => {
    const email = renderDigest(view({ theme: { month: "March", theme: "Life Management  " } }), SITE);
    expect(email.html).toContain(">March theme: Life&nbsp;Management</p>");
  });

  it("keeps a clock time with its AM or PM in the HTML, and plain spaces in the text", () => {
    const when = "Wednesday, March 17, 2027, 7:00 AM – 8:30 AM";
    const email = renderDigest(view({ events: [{ ...EVENT, when }] }), SITE);
    expect(email.html).toContain('7:00&nbsp;AM&nbsp;<span style="white-space:nowrap">–&nbsp;</span>8:30&nbsp;AM');
    expect(email.html).not.toMatch(/\d (AM|PM)/);
    expect(email.text).toContain("  Wednesday, March 17, 2027, 7:00 AM – 8:30 AM (Youth)");
    expect(email.text).not.toContain("&nbsp;");
  });

  it("never splits a range at its dash: no-break spaces on both sides, the dash kept with the next part, for times and for dates", () => {
    // Browsers may break after an en dash even when a no-break space follows it (UAX #14, class BA),
    // so the dash and its trailing space sit in a nowrap span.
    const timed = renderDigest(view({ events: [{ ...EVENT, when: "Friday, March 19, 2027, 7:00 PM – 9:30 PM" }] }), SITE);
    expect(timed.html).toContain('7:00&nbsp;PM&nbsp;<span style="white-space:nowrap">–&nbsp;</span>9:30&nbsp;PM');
    expect(timed.html).not.toMatch(/ –|– /);
    const days = renderDigest(view({ events: [{ ...EVENT, when: "Friday, March 19, 2027 – Sunday, March 21, 2027" }] }), SITE);
    expect(days.html).toContain('2027&nbsp;<span style="white-space:nowrap">–&nbsp;</span>Sunday');
    expect(days.text).toContain("Friday, March 19, 2027 – Sunday, March 21, 2027");
  });

  it("escapes the time line before adding no-break spaces, so a stray ampersand never becomes a fake entity", () => {
    const email = renderDigest(view({ events: [{ ...EVENT, when: "7:00 PM – 9:30 PM & later" }] }), SITE);
    expect(email.html).toContain("9:30&nbsp;PM &amp; later");
    expect(email.html).not.toContain("&amp;nbsp;");
  });

  it("joins the last two words of the theme so one word is never stranded", () => {
    const email = renderDigest(view({ theme: { month: "March", theme: "Life Management" } }), SITE);
    expect(email.html).toContain(">March theme: Life&nbsp;Management</p>");
    expect(email.text).toContain("March theme: Life Management");
    expect(email.text).not.toContain("&nbsp;");
    const long = renderDigest(view({ theme: { month: "April", theme: "Walking in faith together" } }), SITE);
    expect(long.html).toContain(">April theme: Walking in faith&nbsp;together</p>");
    const one = renderDigest(view({ theme: { month: "May", theme: "Rest" } }), SITE);
    expect(one.html).toContain(">May theme: Rest</p>");
  });

  it("makes the standalone summary links 44px tap targets", () => {
    const email = renderDigest(view({ prayerCount: 2, pendingApprovals: 3, moreEvents: 4, events: [{ eventId: "e1", title: "Youth night", when: "Friday", labels: ["Youth"] }] }), SITE);
    for (const label of ["2 new prayer requests in the forum", "3 events waiting for approval", "and 4 more on the calendar"]) {
      const link = email.html.match(new RegExp(`<a [^>]*style="([^"]*)"[^>]*>${label}</a>`));
      expect(link, label).not.toBeNull();
      expect(link![1]).toContain("display:inline-block");
      expect(link![1]).toContain("padding:10px 0");
    }
  });

  it("sizes every standalone link to 44px whatever its paragraph's font size", () => {
    const email = renderDigest(view({ prayerCount: 2, pendingApprovals: 3, moreEvents: 4, events: [{ eventId: "e1", title: "Youth night", when: "Friday", labels: ["Youth"] }] }), SITE);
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

  const THEME = { month: "March", theme: "Life Management" };
  const EVENT = { eventId: "e1", title: "Youth worship night", when: "Friday, March 19, 2027, 6:30 PM – 9:30 PM", labels: ["Youth"] };
  const SMALL = '<span style="font-size:14px;color:#555566;">';
  const NOWRAP = (t: string) => `<span style="white-space:nowrap">${t}</span>`;

  it("sets the month's theme directly under the heading, in Georgia 19px navy, before the greeting", () => {
    const email = renderDigest(view({ theme: THEME }), SITE);
    const after = email.html.slice(email.html.indexOf("</h1>") + 5).trimStart();
    expect(after).toMatch(/^<p style="[^"]*font-family:Georgia[^"]*font-size:19px[^"]*color:#131537[^"]*">March theme: Life&nbsp;Management<\/p>/);
    expect(email.html.indexOf("March theme")).toBeLessThan(email.html.indexOf("Hi Odette"));
  });

  it("adds the verse with (KJV) only when there is one", () => {
    expect(renderDigest(view({ theme: THEME }), SITE).html).not.toContain("KJV");
  });

  it("puts the date and time on one line and the labels on the next, with no leading dot", () => {
    const email = renderDigest(view({ events: [{ ...EVENT, labels: ["Youth", "Manifest Growth"] }] }), SITE);
    expect(email.html).toContain(
      `<br>${SMALL}Friday, March&nbsp;19, 2027, 6:30&nbsp;PM&nbsp;${NOWRAP("–&nbsp;")}9:30&nbsp;PM</span><br>${SMALL}${NOWRAP("Youth&nbsp;·")} ${NOWRAP("Manifest Growth")}</span>`,
    );
    expect(email.html).not.toContain("· Youth");
    expect(email.text).toContain("(Youth · Manifest Growth)");
  });

  it("shows a single label on its own line, with no dot at all", () => {
    const email = renderDigest(view({ events: [EVENT] }), SITE);
    expect(email.html).toContain(`<br>${SMALL}${NOWRAP("Youth")}</span>`);
    expect(email.html).not.toContain("Manifest");
  });

  it("takes label parts as given, never re-splitting a name that holds a dot", () => {
    const email = renderDigest(view({ events: [{ ...EVENT, labels: ["Arts · Media", "Leadership only"] }] }), SITE);
    expect(email.html).toContain(`${NOWRAP("Arts · Media&nbsp;·")} ${NOWRAP("Leadership only")}`);
    expect(email.text).toContain("(Arts · Media · Leadership only)");
  });

  it("never splits a month from its day, or a key date from (blackout)", () => {
    const email = renderDigest(view({ events: [EVENT], keyDates: [{ date: "2027-03-21", label: "Palm Sunday", isBlackout: true }] }), SITE);
    expect(email.html).toContain("week of March&nbsp;15, 2027");
    expect(email.html).toContain("Friday, March&nbsp;19, 2027");
    expect(email.html).toContain(`${NOWRAP("Sunday, March&nbsp;21, 2027:")} Palm Sunday&nbsp;(blackout)`);
    expect(email.html).not.toMatch(/(January|February|March|April|May|June|July|August|September|October|November|December) \d/);
    expect(email.text).toContain("Palm Sunday (blackout)");
  });

  it("keeps the key date whole, and adds (blackout) only on a blackout date", () => {
    const email = renderDigest(
      view({ keyDates: [{ date: "2027-03-21", label: "Palm Sunday", isBlackout: false }, { date: "2027-03-26", label: "Good Friday", isBlackout: true }] }),
      SITE,
    );
    expect(email.html).toContain(`${NOWRAP("Sunday, March&nbsp;21, 2027:")} Palm Sunday</li>`);
    expect(email.html).toContain(`${NOWRAP("Friday, March&nbsp;26, 2027:")} Good Friday&nbsp;(blackout)</li>`);
    expect(email.text).toContain("Sunday, March 21, 2027: Palm Sunday\n");
  });

  it("lets a long key date label wrap between its words, so it can't overflow at 390", () => {
    const label = "Joint leadership and ministry volunteers planning retreat at the camp";
    const email = renderDigest(view({ keyDates: [{ date: "2027-03-26", label, isBlackout: true }] }), SITE);
    const item = /<li[^>]*>([\s\S]*?)<\/li>/.exec(email.html.slice(email.html.indexOf("Key dates")))?.[1] ?? "";
    expect(item).toContain(`${label}&nbsp;(blackout)`);
    // Only the date is held on one line; the label's own spaces stay breakable.
    expect(item.match(/white-space:nowrap/g)).toHaveLength(1);
    expect(item).toContain(NOWRAP("Friday, March&nbsp;26, 2027:"));
  });

  it("sets every item title bold and underlined", () => {
    const email = renderDigest(
      view({ events: [EVENT], updates: [{ id: "u1", title: "Easter schedule", ministry: "Church-wide" }], threads: [{ id: "t1", title: "Photo wall ideas", category: "Ideas" }] }),
      SITE,
    );
    for (const title of ["Youth worship night", "Easter schedule", "Photo wall ideas"]) {
      expect(email.html).toMatch(new RegExp(`<a [^>]*style="[^"]*text-decoration:underline[^"]*"><strong>${title}</strong></a>`));
    }
  });
});
