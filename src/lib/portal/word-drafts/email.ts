import { escapeHtml } from "@/lib/announcements/emails";
import { button, layout, subjectSafe, type PortalEmail } from "../email/templates";
import { type DraftFlag, type FlagInput, normalizeFlags } from "./schema";

export type WordDraftNotice = {
  id: string;
  title: string;
  summary: string;
  /** As the job sent them: plain text, or { text, quote }. Only the text goes in the email. */
  flags: readonly (FlagInput | DraftFlag)[];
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

const HOUSE_TITLE = /^The Word This Week: (.+) \(([^()]+)\)$/;

/** "Illuminate" from "The Word This Week: Illuminate (December 13, 2026)", or null. */
function messageTitle(title: string): string | null {
  return HOUSE_TITLE.exec(title.trim())?.[1].trim() || null;
}

/** The full title, escaped, with the dated end ("Illuminate (December 13, 2026)") kept on one line. */
function titleLine(title: string): string {
  const safe = escapeHtml(title.trim());
  const dated = /\S+ \([^()]*\)$/.exec(safe);
  return dated ? safe.slice(0, dated.index) + dated[0].replace(/ /g, "&nbsp;") : keepEnd(title);
}

function draftContent(ask: string, d: WordDraftNotice, siteUrl: string, subject: string): PortalEmail {
  const url = siteUrl.replace(/\/+$/, "") + wordDraftPath(d.id);
  const heading = `${messageTitle(d.title) ?? "This week’s Word"} ${ask}`;
  const flags = normalizeFlags(d.flags).map((f) => f.text);
  const flagsHtml = flags.length
    ? `<p><strong>Worth a look:</strong></p><ul>${flags.map((f) => `<li>${keepEnd(f)}</li>`).join("")}</ul>`
    : "";
  const preacherHtml = d.preacher ? `<p><strong>Preacher:</strong> ${keepEnd(d.preacher)}</p>` : "";
  const html = layout(
    keepEnd(heading),
    `<p>${titleLine(d.title)}</p>
<p>${keepEnd(d.summary)}</p>
${preacherHtml}
${flagsHtml}
${button(url, "Review and post")}`,
  );
  const text = [
    heading,
    "",
    d.title,
    "",
    d.summary,
    ...(d.preacher ? ["", `Preacher: ${d.preacher}`] : []),
    ...(flags.length ? ["", "Worth a look:", ...flags.map((f) => `- ${f}`)] : []),
    "",
    `Review and post: ${url}`,
  ].join("\n");
  return { subject, html, text };
}

export function wordDraftEmail(d: WordDraftNotice, siteUrl: string): PortalEmail {
  return draftContent("is ready for your OK", d, siteUrl, subjectWith("Ready for your OK: ", d.title));
}

export function wordDraftReminderEmail(d: WordDraftNotice, siteUrl: string): PortalEmail {
  return draftContent("is still waiting for your OK", d, siteUrl, subjectWith("Still waiting: ", d.title));
}

/**
 * `waitingDraftId`: a draft for that Sunday is still waiting (an earlier run's,
 * or one the job saved before this failure), so the email points to it instead
 * of saying nothing goes out.
 */
export function wordDraftFailedEmail(
  n: { serviceDate: string; reason: string; waitingDraftId?: string | null },
  siteUrl: string,
): PortalEmail {
  const when = formatServiceDate(n.serviceDate);
  const base = siteUrl.replace(/\/+$/, "");
  const [next, link, label] = n.waitingDraftId
    ? [`A draft for ${when} is still waiting for your OK.`, base + wordDraftPath(n.waitingDraftId), "Review and post"]
    : ["Nothing goes to the forum this week unless you post it yourself.", base + "/portal/forum", "Open the forum"];
  const html = layout(
    keepEnd("This week’s Word didn’t get drafted"),
    `<p>${keepEnd(`The draft for ${when} didn’t come through.`)}</p>
<p><strong>Reason:</strong> ${keepEnd(n.reason)}</p>
<p>${keepEnd(next)}</p>
<p>${keepEnd("Please check the Mac job.")}</p>
${button(link, label)}`,
  );
  const text = `The draft for ${when} didn’t come through.\n\nReason: ${n.reason}\n\n${next}\n\nPlease check the Mac job.\n\n${label}: ${link}`;
  return { subject: subjectSafe(`This week’s Word didn’t get drafted (${when})`), html, text };
}
