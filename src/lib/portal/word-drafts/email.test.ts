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
    expect(e.html).toContain("Illuminate is ready for your&nbsp;OK</h1>");
    expect(e.html).toContain("Pastor&nbsp;Example</p>");
    // The text is escaped first, so a typed "&nbsp;" or tag stays text.
    expect(e.html).toContain("Keep &amp;nbsp; literal&nbsp;&lt;b&gt;x&lt;/b&gt;</p>");
    expect(e.text).not.toContain("your&nbsp;OK");
    const f = wordDraftFailedEmail({ serviceDate: "2026-12-13", reason: "No captions yet" }, site);
    expect(f.html).toContain("didn’t get&nbsp;drafted</h1>");
    expect(f.html).toContain("come&nbsp;through.</p>");
  });
  it("leads the heading with the ask, taking the message title from the thread title", () => {
    expect(wordDraftEmail(d, site).html).toContain("<h1 style=");
    expect(wordDraftEmail(d, site).html).toMatch(/>Illuminate is ready for your&nbsp;OK<\/h1>/);
    expect(wordDraftReminderEmail(d, site).html).toMatch(/>Illuminate is still waiting for your&nbsp;OK<\/h1>/);
    expect(wordDraftEmail(d, site).text.split("\n")[0]).toBe("Illuminate is ready for your OK");
    expect(wordDraftReminderEmail(d, site).text.split("\n")[0]).toBe("Illuminate is still waiting for your OK");
  });
  it("falls back to This week’s Word when the title isn’t in the house pattern", () => {
    const odd = { ...d, title: "Sunday notes" };
    expect(wordDraftEmail(odd, site).html).toMatch(/>This week’s Word is ready for your&nbsp;OK<\/h1>/);
    expect(wordDraftReminderEmail(odd, site).html).toMatch(/>This week’s Word is still waiting for your&nbsp;OK<\/h1>/);
    expect(wordDraftEmail(odd, site).subject).toBe("Ready for your OK: Sunday notes");
  });
  it("keeps the full title in a body line with the date bound", () => {
    const e = wordDraftEmail(d, site);
    expect(e.html).toContain("The Word This Week: Illuminate&nbsp;(December&nbsp;13,&nbsp;2026)</p>");
    expect(e.text).toContain(`\n\n${d.title}\n`);
  });
  it("shows only the text of quoted flags", () => {
    const e = wordDraftEmail({ ...d, flags: [{ text: "Check the name", quote: "Pastor Dennis" }, "Plain one"] }, site);
    expect(e.html).toContain("<li>Check the&nbsp;name</li>");
    expect(e.html).toContain("<li>Plain&nbsp;one</li>");
    expect(e.html).not.toContain("Pastor Dennis");
    expect(e.text).toContain("- Check the name\n- Plain one");
  });
  it("tells the failure reader nothing goes out and links to the forum", () => {
    const e = wordDraftFailedEmail({ serviceDate: "2026-12-13", reason: "x" }, site);
    expect(e.html).toContain("Nothing goes to the forum this week unless you post it&nbsp;yourself.");
    expect(e.html).toContain('href="https://kclc.example/portal/forum"');
    expect(e.html).toContain("Open the forum");
    expect(e.text).toContain("Nothing goes to the forum this week unless you post it yourself.");
    expect(e.text).toContain("Open the forum: https://kclc.example/portal/forum");
  });
  it("a failure with a draft still waiting points to that draft, not to posting by hand", () => {
    const e = wordDraftFailedEmail({ serviceDate: "2026-12-13", reason: "x", waitingDraftId: "abc" }, site);
    const draftUrl = "https://kclc.example/portal/forum/drafts/abc";
    expect(e.text).not.toContain("Nothing goes to the forum");
    expect(e.html).not.toContain("Nothing goes to the forum");
    expect(e.text).toContain("A draft for December 13, 2026 is still waiting for your OK.");
    expect(e.text).toContain(`Review and post: ${draftUrl}`);
    expect(e.html).toContain(`href="${draftUrl}"`);
    expect(e.html).toContain("Review and post");
    expect(e.html).not.toContain("Open the forum");
    expect(e.subject + e.html + e.text).not.toContain("—");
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
    expect(e.html).not.toContain("drafted and ready");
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
