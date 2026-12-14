import { describe, expect, it } from "vitest";
import { buildConfirmationEmail, buildMediaEmail, type EmailMeta } from "./emails";
import type { AnnouncementInput } from "./schema";

const input: AnnouncementInput = {
  name: "Odette Fraser",
  email: "odette@example.com",
  ministry: "Youth",
  title: "Winter Retreat",
  description: "A weekend away <script>alert(1)</script>",
  nextStep: "Register online",
  startSunday: "2026-12-20",
  endSunday: "2027-01-03",
  placements: ["screens", "spoken"],
  designChoice: "have",
  designFiles: [
    {
      url: "https://abc.public.blob.vercel-storage.com/announcements/2026-12-09/flyer-x1.png",
      pathname: "announcements/2026-12-09/flyer-x1.png",
      name: "flyer.png",
      size: 2_400_000,
      contentType: "image/png",
    },
  ],
  referenceFiles: [],
  audioChoice: "script",
  script: "Join us for the youth winter retreat this January. Sign up today.",
};

const meta: EmailMeta = {
  startSunday: "2026-12-20",
  endSunday: "2027-01-03",
  requestedStart: "2026-12-20",
  moved: false,
  eventOutsideRun: false,
};

describe("buildMediaEmail", () => {
  it("has a scannable subject", () => {
    expect(buildMediaEmail(input, meta).subject).toBe("Announcement · Sun 20 Dec · Youth · Winter Retreat");
  });
  it("escapes user HTML", () => {
    const { html } = buildMediaEmail(input, meta);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
  it("links files by name and shows the full script", () => {
    const { html } = buildMediaEmail(input, meta);
    expect(html).toContain('href="https://abc.public.blob.vercel-storage.com/announcements/2026-12-09/flyer-x1.png"');
    expect(html).toContain("flyer.png");
    expect(html).toContain("Sign up today.");
  });
  it("flags a moved request only when moved", () => {
    expect(buildMediaEmail(input, meta).html).not.toContain("Moved");
    const moved = buildMediaEmail(input, { ...meta, moved: true, requestedStart: "2026-12-13" });
    expect(moved.html).toContain("Moved");
    expect(moved.subject).toContain("(moved)");
  });
  it("flags an event outside the run", () => {
    expect(buildMediaEmail(input, { ...meta, eventOutsideRun: true }).html).toContain("event date falls outside");
  });
});

describe("buildConfirmationEmail", () => {
  it("tells the submitter when it starts", () => {
    const { subject, html } = buildConfirmationEmail(input, meta);
    expect(subject).toBe("We received your announcement: Winter Retreat");
    expect(html).toContain("Sunday, December 20");
    expect(html).toContain("Sunday, January 3");
  });
  it("explains a move", () => {
    const { html } = buildConfirmationEmail(input, { ...meta, moved: true, requestedStart: "2026-12-13" });
    expect(html).toContain("Wednesday");
    expect(html).not.toContain("Tuesday");
  });
});
