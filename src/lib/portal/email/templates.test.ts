import { describe, expect, it } from "vitest";
import { approvedEmail, contactEmail, declinedEmail, eventApprovedEmail, eventDeclinedEmail, DARK, layout, pendingSignupEmail } from "./templates";

const SITE = "https://kclcministries.org";

describe("pendingSignupEmail", () => {
  it("escapes HTML in name and ministries", () => {
    const email = pendingSignupEmail(
      {
        fullName: `<script>alert("x")</script>`,
        email: "odette@example.com",
        phone: null,
        roleTitle: "Lead & co",
        ministries: [`<img src=x onerror=1>`, "Media"],
      },
      SITE,
    );
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).toContain("&lt;img src=x onerror=1&gt;");
    expect(email.html).toContain("Lead &amp; co");
    expect(email.text).toContain("Media");
    expect(email.subject).not.toMatch(/[\r\n]/);
  });

  it("keeps new lines out of the subject", () => {
    const email = pendingSignupEmail(
      { fullName: "Odette\r\nBcc: x@y.z", email: "m@example.com", phone: null, roleTitle: null, ministries: [] },
      SITE,
    );
    expect(email.subject).not.toMatch(/[\r\n]/);
  });

  it("keeps Unicode line and paragraph separators and NEL out of the subject", () => {
    const email = pendingSignupEmail(
      { fullName: "Odette\u2028Bcc: a@b.c\u2029Cc: d@e.f\u0085x", email: "m@example.com", phone: null, roleTitle: null, ministries: [] },
      SITE,
    );
    expect(email.subject).not.toMatch(/[\r\n\u2028\u2029\u0085]/u);
    expect(email.subject).toBe("Staff portal request from Odette Bcc: a@b.c Cc: d@e.f x");
  });
});

describe("approvedEmail", () => {
  it("links to /portal/sign-in on siteUrl", () => {
    const email = approvedEmail("Odette Fraser", `${SITE}/`);
    expect(email.html).toContain(`href="${SITE}/portal/sign-in"`);
    expect(email.text).toContain(`${SITE}/portal/sign-in`);
  });
});

describe("pendingSignupEmail review link", () => {
  it("points admins at the approval queue", () => {
    const email = pendingSignupEmail(
      { fullName: "A B", email: "a@b.c", phone: null, roleTitle: null, ministries: [] },
      `${SITE}/`,
    );
    expect(email.html).toContain(`href="${SITE}/portal/admin"`);
    expect(email.text).toContain(`Review in the portal: ${SITE}/portal/admin`);
  });
});

describe("copy rules", () => {
  it("uses no em dashes", () => {
    const all = [
      pendingSignupEmail({ fullName: "A B", email: "a@b.c", phone: "4165550100", roleTitle: "Lead", ministries: ["Youth"] }, SITE),
      approvedEmail("A B", SITE),
      declinedEmail("A B"),
    ];
    for (const e of all) expect(`${e.subject}${e.html}${e.text}`).not.toContain("—");
  });
});

const EVENT = {
  ownerName: "Odette Fraser",
  title: "Youth <games> night",
  when: "Sunday, March 14, 2027, 7:00 PM – 9:00 PM",
  eventId: "evt-1",
};

describe("eventApprovedEmail", () => {
  it("names the event, links to it and escapes the title", () => {
    const email = eventApprovedEmail(EVENT, `${SITE}/`);
    expect(email.subject).toBe("Approved: Youth <games> night");
    expect(email.html).toContain("Youth &lt;games&gt; night");
    expect(email.html).not.toContain("<games>");
    expect(email.html).toContain(`href="${SITE}/portal/calendar/evt-1"`);
    expect(email.text).toContain("Sunday, March 14, 2027, 7:00 PM – 9:00 PM");
    expect(email.text).toContain(`${SITE}/portal/calendar/evt-1`);
  });
});

describe("eventDeclinedEmail", () => {
  it("includes the reason when given, escaped", () => {
    const email = eventDeclinedEmail({ ...EVENT, reason: "Clashes with <b>Easter</b>" }, SITE);
    expect(email.subject).toBe("Needs a look: Youth <games> night");
    expect(email.html).toContain("Clashes with &lt;b&gt;Easter&lt;/b&gt;");
    expect(email.text).toContain("Reason: Clashes with <b>Easter</b>");
  });

  it("uses the soft wording and never says it wasn't approved", () => {
    const email = eventDeclinedEmail({ ...EVENT, reason: null }, SITE);
    expect(email.html).toContain("Your event needs a look");
    expect(email.text).toContain("didn’t go on the staff calendar this time.");
    expect(`${email.subject}${email.html}${email.text}`).not.toMatch(/not approved|wasn.t approved/i);
  });

  it("leaves the reason out when there isn't one", () => {
    const email = eventDeclinedEmail({ ...EVENT, reason: null }, SITE);
    expect(email.text).not.toContain("Reason:");
  });

  it("keeps new lines out of the subject", () => {
    expect(eventDeclinedEmail({ ...EVENT, title: "A\r\nBcc: x@y.z", reason: null }, SITE).subject).not.toMatch(/[\r\n]/);
  });

  it("uses no em dashes", () => {
    const a = eventApprovedEmail(EVENT, SITE);
    const d = eventDeclinedEmail({ ...EVENT, reason: "x" }, SITE);
    expect(`${a.html}${a.text}${d.html}${d.text}`).not.toContain("—");
  });
});

describe("contactEmail", () => {
  it("shows the sender's church role next to their self-chosen name", () => {
    const email = contactEmail({ senderName: "Pastor Admin", senderRole: "staff", message: "Hi" }, SITE);
    expect(email.subject).toBe("Message from Pastor Admin (Staff) via the KCLC staff portal");
    expect(email.html).toContain("<strong>Pastor Admin</strong> (Staff)");
    expect(email.text).toContain("Pastor Admin (Staff) sent you this");
  });

  it.each([
    ["admin", "Admin"],
    ["leadership", "Leadership"],
    ["member", "Member"],
  ] as const)("labels %s as %s", (role, label) => {
    expect(contactEmail({ senderName: "Ada", senderRole: role, message: "Hi" }, SITE).subject).toContain(`Ada (${label})`);
  });
});

describe("portal email type", () => {
  const html = approvedEmail("Odette", "https://kclcministries.org/").html;
  it("sets body text in Calibri, with Carlito and Arial behind it", () => {
    expect(html).toMatch(/<body style="[^"]*font-family:Calibri, Carlito, 'Segoe UI', Arial, Helvetica, sans-serif;/);
  });
  it("sets the heading in Georgia, like the portal", () => {
    expect(html).toMatch(/<h1 style="[^"]*font-family:Georgia, 'Times New Roman', serif;/);
  });
});

describe("layout", () => {
  const html = layout("Your week at Kingsway", "<p>Body</p>");

  it("is a full document: lang, charset, viewport, light colour scheme and a title", () => {
    expect(html).toMatch(/^<!DOCTYPE html><html lang="en"><head>/);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('<meta name="supported-color-schemes" content="light dark">');
    expect(html).toContain("<title>Your week at Kingsway</title>");
  });

  it("has a dark rule that keeps the header navy and the text at 4.5:1 or better", () => {
    const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
    expect(style).toContain("@media (prefers-color-scheme: dark)");
    // The band is never recoloured: its navy and its white and gold lockup are inline and no dark rule targets them.
    expect(style).not.toContain(".band");
    expect(html).toMatch(/<td class="band" style="background:#131537;/);
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    expect(ratio(DARK.text, DARK.card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(DARK.link, DARK.card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(DARK.label, DARK.card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#131537", "#E8B820")).toBeGreaterThanOrEqual(4.5);
    for (const color of Object.values(DARK)) expect(style).toContain(color);
  });

  it("opens on the portal lockup: Kingsway in Georgia 20px white over STAFF PORTAL in gold caps", () => {
    expect(html).not.toContain("KCLC STAFF PORTAL");
    expect(html).toMatch(/<div style="[^"]*font-family:Georgia[^"]*font-size:20px[^"]*color:#ffffff[^"]*">Kingsway<\/div>/);
    expect(html).toMatch(/<div style="[^"]*font-size:11px[^"]*font-weight:bold[^"]*letter-spacing:2px[^"]*color:#E8B820[^"]*">STAFF PORTAL<\/div>/);
    expect(html).toContain("border-top:4px solid #E8B820");
  });

  it("every portal email gets the lockup", () => {
    expect(approvedEmail("Odette", "https://kclcministries.org").html).toContain(">Kingsway</div>");
  });
});
