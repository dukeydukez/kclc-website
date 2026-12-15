import { describe, expect, it } from "vitest";
import { formatServiceDate, wordDraftEmail, wordDraftFailedEmail, wordDraftPath, wordDraftReminderEmail } from "./email";

const d = {
  id: "abc-123",
  title: "The Word This Week: Illuminate (December 13, 2026)",
  summary: "Walk in the light <b>today</b>.",
  flags: ["Check the verse", "Name spelling <i>"],
  preacher: "Pastor Example",
  serviceDate: "2026-12-13",
};
const site = "https://kclc.example/";
const url = "https://kclc.example/portal/forum/drafts/abc-123";

describe("word draft emails", () => {
  it("leaves out the Preacher line when preacher is empty, in both formats", () => {
    for (const build of [wordDraftEmail, wordDraftReminderEmail]) {
      const e = build({ ...d, preacher: "" }, site);
      expect(e.html).not.toContain("Preacher");
      expect(e.text).not.toContain("Preacher");
      const full = build(d, site);
      expect(full.html).toContain("Preacher:");
      expect(full.text).toContain("Preacher: Pastor Example");
    }
  });
  it("builds the path", () => {
    expect(wordDraftPath("abc")).toBe("/portal/forum/drafts/abc");
  });
  it("draft email", () => {
    const e = wordDraftEmail(d, site);
    expect(e.subject).toBe(`Ready for your OK: ${d.title}`);
    expect(e.html).toContain(`href="${url}"`);
    expect(e.html).toContain("Review and post");
    expect(e.html).toContain("<li>Check the&nbsp;verse</li>");
    expect(e.html).toContain("Name spelling&nbsp;&lt;i&gt;");
    expect(e.html).toContain("&lt;b&gt;today&lt;/b&gt;");
    expect(e.html).not.toContain("<b>today</b>");
    expect(e.text).toContain(url);
    expect(e.text).toContain("- Check the verse");
  });
  it("ties the last two words of the heading and every paragraph, after escaping", () => {
    const e = wordDraftEmail({ ...d, summary: "Keep &nbsp; literal <b>x</b>" }, site);
    expect(e.html).toContain("Illuminate (December 13,&nbsp;2026)</h1>");
    expect(e.html).toContain("ready for&nbsp;you.</p>");
    expect(e.html).toContain("Pastor&nbsp;Example</p>");
    // The text is escaped first, so a typed "&nbsp;" or tag stays text.
    expect(e.html).toContain("Keep &amp;nbsp; literal&nbsp;&lt;b&gt;x&lt;/b&gt;</p>");
    expect(e.text).toContain("Illuminate (December 13, 2026)");
    expect(e.text).not.toContain("13,&nbsp;2026");
    const f = wordDraftFailedEmail({ serviceDate: "2026-12-13", reason: "No captions yet" }, site);
    expect(f.html).toContain("didn’t get&nbsp;drafted</h1>");
    expect(f.html).toContain("come&nbsp;through.</p>");
  });
  it("omits the flag list when none", () => {
    const e = wordDraftEmail({ ...d, flags: [] }, site);
    expect(e.html).not.toContain("<li>");
  });
  it("reminder email", () => {
    const e = wordDraftReminderEmail(d, site);
    expect(e.subject).toBe(`Still waiting: ${d.title}`);
    expect(e.html).toContain("still waiting");
    expect(e.html).toContain(url);
  });
  it("failed email", () => {
    const e = wordDraftFailedEmail({ serviceDate: "2026-12-13", reason: "No <transcript>" }, site);
    expect(e.subject).toBe("This week’s Word didn’t get drafted (December 13, 2026)");
    expect(e.html).toContain("No&nbsp;&lt;transcript&gt;");
    expect(e.html).toContain("Please check the Mac&nbsp;job.");
    expect(e.text).toContain("No <transcript>");
  });
  it("keeps subjects within 120 characters and keeps the prefix", () => {
    const long = { ...d, title: "T".repeat(300) };
    for (const e of [wordDraftEmail(long, site), wordDraftReminderEmail(long, site)]) {
      expect(e.subject.length).toBeLessThanOrEqual(120);
    }
    expect(wordDraftEmail(long, site).subject.startsWith("Ready for your OK: T")).toBe(true);
    expect(wordDraftReminderEmail(long, site).subject.startsWith("Still waiting: T")).toBe(true);
    const emoji = wordDraftEmail({ ...d, title: "😀".repeat(200) }, site).subject;
    expect(emoji.length).toBeLessThanOrEqual(120);
    expect(emoji).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });
  it("shows an invalid service date as given and encodes the id", () => {
    expect(wordDraftFailedEmail({ serviceDate: "soon", reason: "x" }, site).subject).toContain("(soon)");
    expect(wordDraftPath("a/b c")).toBe("/portal/forum/drafts/a%2Fb%20c");
  });
  it("uses no em dashes", () => {
    for (const e of [wordDraftEmail(d, site), wordDraftReminderEmail(d, site), wordDraftFailedEmail({ serviceDate: "2026-12-13", reason: "x" }, site)]) {
      expect(e.subject + e.html + e.text).not.toContain("—");
    }
  });
});

describe("formatServiceDate", () => {
  it("reads the date as plain parts", () => {
    expect(formatServiceDate("2026-12-13")).toBe("December 13, 2026");
    expect(formatServiceDate("2027-01-03")).toBe("January 3, 2027");
  });
});
