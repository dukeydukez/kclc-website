import { escapeHtml } from "@/lib/announcements/emails";
import type { ChurchRole } from "../database.aliases";

export type PortalEmail = { subject: string; html: string; text: string };

export type PendingProfile = {
  fullName: string;
  email: string;
  phone: string | null;
  roleTitle: string | null;
  ministries: readonly string[];
};

const NAVY = "#131537";
const GOLD = "#E8B820";
const BURGUNDY = "#6B2640";
const OFFWHITE = "#F5F5F0";
/**
 * Dark mode for mail apps that honour prefers-color-scheme: the page and the card go dark, the band
 * stays navy, text is near white, links gold, labels a light rose. Every pair is 4.5:1 or better.
 */
export const DARK = { page: "#0B0C1C", card: "#1B1D40", text: "#F1F1EA", link: "#E8B820", label: "#F0C4D2" } as const;
const DARK_CSS = `<style>@media (prefers-color-scheme: dark){
body,.pg{background:${DARK.page} !important}
.card{background:${DARK.card} !important}
.bd,.bd p,.bd h1,.bd li,.bd td,.bd div,.bd span,.bd strong{color:${DARK.text} !important}
.bd a{color:${DARK.link} !important}
.bd a.btn{color:${NAVY} !important}
.bd td.lbl{color:${DARK.label} !important}
}</style>`;
// The portal's type, as far as mail apps allow: Calibri (Windows, Outlook), Carlito
// where it's installed, then Arial. Headings in Georgia, the portal's display face.
const FONT = "Calibri, Carlito, 'Segoe UI', Arial, Helvetica, sans-serif";
export const DISPLAY_FONT = "Georgia, 'Times New Roman', serif";

/** Subjects are headers: no line breaks, kept short. */
// CR, LF, U+2028, U+2029 and NEL all end a line somewhere; none belong in a header.
export const subjectSafe = (value: string) => value.replace(/[\r\n\p{Zl}\p{Zp}\u0085]+/gu, " ").trim().slice(0, 120);

const origin = (siteUrl: string) => siteUrl.replace(/\/+$/, "");

/**
 * Every portal email's frame. The band is the portal's lockup in text:
 * "Kingsway" in the display serif over "STAFF PORTAL" in gold caps, under the
 * gold rule. `heading` is already safe HTML; it is also the document title.
 */
export function layout(heading: string, body: string): string {
  const head = `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">${DARK_CSS}<title>${heading}</title></head>`;
  return `<!DOCTYPE html><html lang="en">${head}<body style="margin:0;background:${OFFWHITE};font-family:${FONT};color:${NAVY};">
<table role="presentation" class="pg" width="100%" cellpadding="0" cellspacing="0" style="background:${OFFWHITE};padding:24px 0;"><tr><td align="center">
<table role="presentation" class="card" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-top:4px solid ${GOLD};">
<tr><td class="band" style="background:${NAVY};padding:18px 28px;">
<div style="font-family:${DISPLAY_FONT};font-size:20px;line-height:24px;color:#ffffff;">Kingsway</div>
<div style="font-family:${FONT};font-size:11px;line-height:16px;font-weight:bold;letter-spacing:2px;color:${GOLD};">STAFF PORTAL</div>
</td></tr>
<tr><td class="bd" style="padding:28px;font-size:16px;line-height:1.5;">
<h1 style="margin:0 0 16px;font-family:${DISPLAY_FONT};font-size:24px;font-weight:normal;color:${NAVY};">${heading}</h1>
${body}
</td></tr></table></td></tr></table></body></html>`;
}

export function button(href: string, label: string): string {
  return `<p style="margin:24px 0;"><a class="btn" href="${escapeHtml(href)}" style="background:${GOLD};color:${NAVY};padding:12px 20px;text-decoration:none;font-weight:bold;display:inline-block;">${escapeHtml(label)}</a></p>`;
}

function row(label: string, value: string): string {
  return `<tr><td class="lbl" style="padding:6px 12px 6px 0;color:${BURGUNDY};font-weight:bold;vertical-align:top;">${label}</td><td style="padding:6px 0;">${value}</td></tr>`;
}

export function pendingSignupEmail(profile: PendingProfile, siteUrl: string): PortalEmail {
  const reviewUrl = `${origin(siteUrl)}/portal/admin`;
  const ministries = profile.ministries.length ? profile.ministries.join(", ") : "None listed";
  const fields: [string, string][] = [
    ["Name", profile.fullName],
    ["Email", profile.email],
    ["Phone", profile.phone ?? "Not given"],
    ["Role", profile.roleTitle ?? "Not given"],
    ["Ministries", ministries],
  ];
  const html = layout(
    "New staff portal request",
    `<p>Someone has confirmed their email and is waiting for approval.</p>
<table role="presentation" cellpadding="0" cellspacing="0">${fields.map(([l, v]) => row(l, escapeHtml(v))).join("")}</table>
${button(reviewUrl, "Review in the portal")}
<p style="font-size:14px;color:#555566;">Reply to this email to reach them directly.</p>`,
  );
  const text = [
    "New staff portal request",
    "",
    "Someone has confirmed their email and is waiting for approval.",
    "",
    ...fields.map(([l, v]) => `${l}: ${v}`),
    "",
    `Review in the portal: ${reviewUrl}`,
  ].join("\n");
  return { subject: subjectSafe(`Staff portal request from ${profile.fullName}`), html, text };
}

export function approvedEmail(name: string, siteUrl: string): PortalEmail {
  const signInUrl = `${origin(siteUrl)}/portal/sign-in`;
  const html = layout(
    "You’re approved",
    `<p>Hi ${escapeHtml(name)},</p>
<p>Your KCLC staff portal account is ready. You can sign in now.</p>
${button(signInUrl, "Sign in")}`,
  );
  const text = `Hi ${name},\n\nYour KCLC staff portal account is ready. You can sign in now.\n\nSign in: ${signInUrl}`;
  return { subject: "Your KCLC staff portal account is ready", html, text };
}

export function declinedEmail(name: string): PortalEmail {
  const html = layout(
    "About your staff portal request",
    `<p>Hi ${escapeHtml(name)},</p>
<p>We weren’t able to approve your KCLC staff portal request. If you think this is a mistake, please speak with the church office.</p>`,
  );
  const text = `Hi ${name},\n\nWe weren’t able to approve your KCLC staff portal request. If you think this is a mistake, please speak with the church office.`;
  return { subject: "About your KCLC staff portal request", html, text };
}

export type EventNotice = {
  ownerName: string;
  title: string;
  /** Already formatted in Toronto, e.g. "Sunday, March 14, 2027, 7:00 PM – 9:00 PM". */
  when: string;
  eventId: string;
};

export function eventApprovedEmail(notice: EventNotice, siteUrl: string): PortalEmail {
  const eventUrl = `${origin(siteUrl)}/portal/calendar/${encodeURIComponent(notice.eventId)}`;
  const html = layout(
    "Your event is approved",
    `<p>Hi ${escapeHtml(notice.ownerName)},</p>
<p><strong>${escapeHtml(notice.title)}</strong> is confirmed on the staff calendar.</p>
<p>${escapeHtml(notice.when)}</p>
${button(eventUrl, "View the event")}`,
  );
  const text = [
    `Hi ${notice.ownerName},`,
    "",
    `${notice.title} is confirmed on the staff calendar.`,
    notice.when,
    "",
    `View the event: ${eventUrl}`,
  ].join("\n");
  return { subject: subjectSafe(`Approved: ${notice.title}`), html, text };
}

export function eventDeclinedEmail(notice: EventNotice & { reason: string | null }, siteUrl: string): PortalEmail {
  const calendarUrl = `${origin(siteUrl)}/portal/calendar`;
  const reason = notice.reason?.trim() || null;
  const html = layout(
    "Your event needs a look",
    `<p>Hi ${escapeHtml(notice.ownerName)},</p>
<p><strong>${escapeHtml(notice.title)}</strong> didn’t go on the staff calendar this time.</p>
<p>${escapeHtml(notice.when)}</p>
${reason ? `<p><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ""}
<p>You can propose it again with a different date or location.</p>
${button(calendarUrl, "Open the calendar")}`,
  );
  const text = [
    `Hi ${notice.ownerName},`,
    "",
    `${notice.title} didn’t go on the staff calendar this time.`,
    notice.when,
    ...(reason ? ["", `Reason: ${reason}`] : []),
    "",
    "You can propose it again with a different date or location.",
    `Open the calendar: ${calendarUrl}`,
  ].join("\n");
  return { subject: subjectSafe(`Needs a look: ${notice.title}`), html, text };
}

export type AnnouncementNotice = {
  postId: string;
  title: string;
  /** Already safe HTML from renderPostMarkdown. */
  bodyHtml: string;
  bodyText: string;
  authorName: string | null;
};

/** A church-wide update. Links to the post and to /portal/account to turn these off. */
export function announcementEmail(notice: AnnouncementNotice, siteUrl: string): PortalEmail {
  const postUrl = `${origin(siteUrl)}/portal/updates#post-${encodeURIComponent(notice.postId)}`;
  const accountUrl = `${origin(siteUrl)}/portal/account`;
  const byline = notice.authorName ? `Posted by ${notice.authorName}` : "A church-wide update";
  const html = layout(
    escapeHtml(notice.title),
    `<p style="margin:0 0 16px;font-size:14px;color:${BURGUNDY};">${escapeHtml(byline)}</p>
<div>${notice.bodyHtml}</div>
${button(postUrl, "Read it in the portal")}
<p style="font-size:13px;color:#555566;">You get these because announcement emails are on for your account. <a href="${escapeHtml(accountUrl)}" style="color:${NAVY};">Turn them off in My account</a>.</p>`,
  );
  const text = [
    notice.title,
    byline,
    "",
    notice.bodyText.trim(),
    "",
    `Read it in the portal: ${postUrl}`,
    "",
    `To stop these emails, turn off announcement emails in My account: ${accountUrl}`,
  ].join("\n");
  return { subject: subjectSafe(notice.title), html, text };
}

// The sender's church role is set by an admin; the name is self-chosen. The
// role sits next to the name so a rename can't pass as someone senior.
export type ContactNotice = { senderName: string; senderRole: ChurchRole; message: string };

const CHURCH_ROLE_LABELS: Record<ChurchRole, string> = {
  super_admin: "Super admin",
  admin: "Admin",
  leadership: "Leadership",
  staff: "Staff",
  member: "Member",
};

/**
 * A "Contact me" message relayed from the directory. Plain text in, escaped
 * for HTML; line breaks kept. The sender's address goes in reply-to, never here.
 */
export function contactEmail(notice: ContactNotice, siteUrl: string): PortalEmail {
  const directoryUrl = `${origin(siteUrl)}/portal/directory`;
  const sender = notice.senderName.replace(/[\r\n]+/g, " ").trim() || "A KCLC staff member";
  const role = CHURCH_ROLE_LABELS[notice.senderRole] ?? "Staff";
  const bodyHtml = escapeHtml(notice.message).replace(/\r?\n/g, "<br>");
  const html = layout(
    "A message through the directory",
    `<p><strong>${escapeHtml(sender)}</strong> (${role}) sent you this through the staff portal directory.</p>
<div style="margin:16px 0;padding:16px;background:${OFFWHITE};border-left:4px solid ${GOLD};">${bodyHtml}</div>
<p>Reply to this email to answer them directly.</p>
<p style="font-size:13px;color:#555566;">Your own address isn’t shown to them until you reply. <a href="${escapeHtml(directoryUrl)}" style="color:${NAVY};">Open the directory</a></p>`,
  );
  const text = [
    `${sender} (${role}) sent you this through the staff portal directory.`,
    "",
    notice.message,
    "",
    "Reply to this email to answer them directly.",
    `Your own address isn’t shown to them until you reply. Directory: ${directoryUrl}`,
  ].join("\n");
  return { subject: subjectSafe(`Message from ${sender} (${role}) via the KCLC staff portal`), html, text };
}
