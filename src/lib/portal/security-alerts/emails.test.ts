import { describe, expect, it } from "vitest";
import { adminAlertEmail, formatAlertTime, personAlertEmail, type AlertFacts } from "./emails";

// 3:42 p.m. Toronto on December 16, 2026 (EST, UTC-5).
const AT = new Date("2026-12-16T20:42:00Z");
const FACTOR_ID = "9b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";

const base: AlertFacts = {
  event: "factor_added",
  factorType: "totp",
  occurredAt: AT,
  personName: "Tia Team",
  personEmail: "tia@kclc.test",
  personOpensSensitive: true,
};

const all = (facts: AlertFacts) => {
  const person = personAlertEmail(facts);
  const admin = adminAlertEmail(facts);
  return [person, admin].filter((e) => e !== null).flatMap((e) => [e.subject, e.html, e.text]);
};

describe("formatAlertTime", () => {
  it("writes Toronto time as Month Day, Year at h:mm a.m./p.m.", () => {
    expect(formatAlertTime(AT)).toBe("December 16, 2026 at 3:42 p.m.");
    expect(formatAlertTime(new Date("2026-07-01T13:05:00Z"))).toBe("July 1, 2026 at 9:05 a.m.");
  });
});

describe("personAlertEmail", () => {
  it("a new authenticator: what changed, when, the one-day wait and who to tell", () => {
    const email = personAlertEmail(base);
    expect(email?.subject).toBe("Two-step sign-in: a new authenticator was added");
    expect(email?.text).toBe(
      [
        "A new authenticator was added",
        "",
        "Hi Tia Team,",
        "",
        "On December 16, 2026 at 3:42 p.m., an authenticator app was added to your KCLC staff portal account.",
        "",
        "For your safety, it can’t open sensitive folders until a day has passed.",
        "",
        "If this was you, you don’t need to do anything. If this wasn’t you, tell Dwayne right away.",
      ].join("\n"),
    );
    expect(email?.html).toContain("If this wasn’t you, tell Dwayne right\u00a0away.");
  });

  it("leaves the one-day-wait line out for someone who can't open a sensitive folder", () => {
    const email = personAlertEmail({ ...base, personOpensSensitive: false });
    expect(email?.text).not.toContain("sensitive folders");
    expect(email?.html).not.toContain("sensitive folders");
    expect(email?.text).toBe(
      [
        "A new authenticator was added",
        "",
        "Hi Tia Team,",
        "",
        "On December 16, 2026 at 3:42 p.m., an authenticator app was added to your KCLC staff portal account.",
        "",
        "If this was you, you don’t need to do anything. If this wasn’t you, tell Dwayne right away.",
      ].join("\n"),
    );
  });

  it("the removed email tells Dwayne, and never mentions sensitive folders", () => {
    const email = personAlertEmail({ ...base, event: "factor_removed" });
    expect(email?.text).toContain("If this wasn’t you, tell Dwayne right away.");
    expect(email?.text).not.toContain("super admin");
  });

  it("the two super admin emails still say super admin where they speak to one", () => {
    expect(adminAlertEmail(base).text).not.toContain("tell Dwayne");
  });

  it("a removed authenticator", () => {
    const email = personAlertEmail({ ...base, event: "factor_removed", personName: null });
    expect(email?.subject).toBe("Two-step sign-in: an authenticator was removed");
    expect(email?.text).toContain("Hello,");
    expect(email?.text).toContain("On December 16, 2026 at 3:42 p.m., an authenticator app was removed from your KCLC staff portal account.");
  });

  it("names a non-TOTP factor plainly", () => {
    expect(personAlertEmail({ ...base, factorType: "phone" })?.text).toContain("a two-step sign-in method was added");
  });

  it("sends nothing to the person for the daily check's finding", () => {
    expect(personAlertEmail({ ...base, event: "factor_unledgered" })).toBeNull();
  });
});

describe("adminAlertEmail", () => {
  it("names the person and their email for a change", () => {
    const email = adminAlertEmail(base);
    expect(email.subject).toBe("Two-step sign-in changed: Tia Team");
    expect(email.text).toContain(
      "On December 16, 2026 at 3:42 p.m., an authenticator app was added to the staff portal account of Tia Team (tia@kclc.test).",
    );
    expect(email.text).toContain("We’ve emailed them too.");
    expect(adminAlertEmail({ ...base, event: "factor_removed" }).text).toContain("an authenticator app was removed from");
  });

  it("explains the daily check's finding", () => {
    const email = adminAlertEmail({ ...base, event: "factor_unledgered" });
    expect(email.subject).toBe("Two-step sign-in check: Tia Team");
    expect(email.text).toContain("The daily check found an authenticator app on the staff portal account of Tia Team (tia@kclc.test)");
    expect(email.text).toContain("Ask Tia Team whether they added it.");
  });

  it("escapes names in HTML and keeps subjects to one line", () => {
    const email = adminAlertEmail({ ...base, personName: "<b>Eve</b>\r\nBcc: x@y" });
    expect(email.html).not.toContain("<b>Eve</b>");
    expect(email.subject).not.toMatch(/[\r\n]/);
  });
});

describe("every alert email", () => {
  it("never carries a code, a secret or a factor id, and has no em dashes or straight apostrophes in the wording", () => {
    for (const event of ["factor_added", "factor_removed", "factor_unledgered"] as const) {
      for (const part of all({ ...base, event })) {
        expect(part).not.toContain(FACTOR_ID);
        expect(part).not.toMatch(/secret|setup key|QR/i);
        expect(part).not.toContain("—");
      }
      for (const part of [personAlertEmail({ ...base, event })?.text, adminAlertEmail({ ...base, event }).text]) {
        if (!part) continue;
        expect(part).not.toMatch(/[a-z]'[a-z]/i);
        // No six-digit code in the words (the HTML frame has hex colours, so text only).
        expect(part).not.toMatch(/\b\d{6}\b/);
      }
    }
  });
});

describe("no stranded last word", () => {
  const NBSP = "\u00a0";

  it("binds the last two words of every HTML paragraph, and leaves the plain text alone", () => {
    const person = personAlertEmail(base);
    expect(person?.html).toContain(`tell Dwayne right${NBSP}away.</p>`);
    expect(person?.text).toContain("tell Dwayne right away.");
    expect(person?.text).not.toContain(NBSP);
    const admin = adminAlertEmail(base);
    expect(admin.html).toContain(`Tia${NBSP}Team${NBSP}(tia@kclc.test).</p>`);
    expect(admin.text).not.toContain(NBSP);
  });

  it("keeps a whole personal name together in the HTML, and never in the plain text", () => {
    const facts = { ...base, personName: "Odette Fraser", personEmail: "odette@kclc.test" };
    const person = personAlertEmail(facts);
    expect(person?.html).toContain(`Hi Odette${NBSP}Fraser,`);
    expect(person?.text).toContain("Hi Odette Fraser,");
    const admin = adminAlertEmail({ ...facts, event: "factor_unledgered" });
    expect(admin.html).toContain(`Odette${NBSP}Fraser (odette@kclc.test)`);
    expect(admin.html).toContain(`Ask Odette${NBSP}Fraser whether`);
    expect(admin.html).toContain(`Odette${NBSP}Fraser’s`);
    expect(admin.text).not.toContain(NBSP);
  });

  it("does not glue a very long last token to the word before it", () => {
    const long = "a".repeat(30);
    const admin = adminAlertEmail({ ...base, personName: null, personEmail: `${long}@kclc.test` });
    expect(admin.html).not.toContain(`${NBSP}${long}`);
    expect(admin.html).toContain(`account of ${long}@kclc.test.`);
  });
});
