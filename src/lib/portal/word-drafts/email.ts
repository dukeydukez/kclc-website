import { escapeHtml } from "@/lib/announcements/emails";
import { button, layout, subjectSafe, type PortalEmail } from "../email/templates";

export type WordDraftNotice = {
  id: string;
  title: string;
  summary: string;
  flags: readonly string[];
  preacher: string;
  serviceDate: string;
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const wordDraftPath = (id: string) => "/portal/forum/drafts/" + encodeURIComponent(id);

/** "2026-12-13" to "December 13, 2026", read as plain parts so no time zone can shift the day. */
export function formatServiceDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12) return value;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const SUBJECT_MAX = 120;

/** Escaped text whose last two words can't part, so no line of the email ends on one word. */
function keepEnd(value: string): string {
  return escapeHtml(value).replace(/ +(\S+)\s*$/, "&nbsp;$1");
}

/** Prefix plus title, with only the title shortened (by code point) so the prefix survives. */
function subjectWith(prefix: string, title: string): string {
  const clean = subjectSafe(title);
  let out = "";
  for (const ch of Array.from(clean)) {
    if (prefix.length + out.length + ch.length > SUBJECT_MAX) break;
    out += ch;
  }
  return subjectSafe(prefix + out);
}

function draftContent(lead: string, d: WordDraftNotice, siteUrl: string, subject: string): PortalEmail {
  const url = siteUrl.replace(/\/+$/, "") + wordDraftPath(d.id);
  const flagsHtml = d.flags.length
    ? `<p><strong>Worth a look:</strong></p><ul>${d.flags.map((f) => `<li>${keepEnd(f)}</li>`).join("")}</ul>`
    : "";
  const preacherHtml = d.preacher ? `<p><strong>Preacher:</strong> ${keepEnd(d.preacher)}</p>` : "";
  const html = layout(
    keepEnd(d.title),
    `<p>${keepEnd(lead)}</p>
<p>${keepEnd(d.summary)}</p>
${preacherHtml}
${flagsHtml}
${button(url, "Review and post")}`,
  );
  const text = [
    d.title,
    "",
    lead,
    "",
    d.summary,
    ...(d.preacher ? ["", `Preacher: ${d.preacher}`] : []),
    ...(d.flags.length ? ["", "Worth a look:", ...d.flags.map((f) => `- ${f}`)] : []),
    "",
    `Review and post: ${url}`,
  ].join("\n");
  return { subject, html, text };
}

export function wordDraftEmail(d: WordDraftNotice, siteUrl: string): PortalEmail {
  return draftContent("This week’s Word is drafted and ready for you.", d, siteUrl, subjectWith("Ready for your OK: ", d.title));
}

export function wordDraftReminderEmail(d: WordDraftNotice, siteUrl: string): PortalEmail {
  return draftContent("This draft is still waiting for your OK.", d, siteUrl, subjectWith("Still waiting: ", d.title));
}

export function wordDraftFailedEmail(n: { serviceDate: string; reason: string }, _siteUrl: string): PortalEmail {
  const when = formatServiceDate(n.serviceDate);
  const html = layout(
    keepEnd("This week’s Word didn’t get drafted"),
    `<p>${keepEnd(`The draft for ${when} didn’t come through.`)}</p>
<p><strong>Reason:</strong> ${keepEnd(n.reason)}</p>
<p>${keepEnd("Please check the Mac job.")}</p>`,
  );
  const text = `The draft for ${when} didn’t come through.\n\nReason: ${n.reason}\n\nPlease check the Mac job.`;
  return { subject: subjectSafe(`This week’s Word didn’t get drafted (${when})`), html, text };
}
