import { describe, expect, it } from "vitest";
import { approvedEmail, declinedEmail, pendingSignupEmail } from "./templates";

const SITE = "https://kclcministries.org";

describe("pendingSignupEmail", () => {
  it("escapes HTML in name and ministries", () => {
    const email = pendingSignupEmail(
      {
        fullName: `<script>alert("x")</script>`,
        email: "marsha@example.com",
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
      { fullName: "Marsha\r\nBcc: x@y.z", email: "m@example.com", phone: null, roleTitle: null, ministries: [] },
      SITE,
    );
    expect(email.subject).not.toMatch(/[\r\n]/);
  });
});

describe("approvedEmail", () => {
  it("links to /portal/sign-in on siteUrl", () => {
    const email = approvedEmail("Marsha Brown", `${SITE}/`);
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
