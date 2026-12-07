import { formatSunday, formatSundayShort, weeksBetween, type IsoDate } from "./schedule";
import {
  PLACEMENTS,
  secondsForWords,
  wordCount,
  type AnnouncementInput,
  type UploadedFile,
} from "./schema";

export interface EmailMeta {
  startSunday: IsoDate;
  endSunday: IsoDate;
  requestedStart: IsoDate;
  moved: boolean;
  eventOutsideRun: boolean;
}

interface BuiltEmail {
  subject: string;
  html: string;
}

const NAVY = "#131430";
const GOLD = "#F1C22A";
const BURGUNDY = "#692638";
const MUTED = "#5b5d70";
const FONT = "Arial, Helvetica, sans-serif";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const text = (value: string | undefined) => escapeHtml(value ?? "").replace(/\n/g, "<br>");

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function fileLinks(files: readonly UploadedFile[]): string {
  return files
    .map((f) => {
      const duration = f.durationSec ? `, ${Math.round(f.durationSec)} s` : "";
      return `<a href="${escapeHtml(f.url)}" style="color:${BURGUNDY};font-weight:bold;">${escapeHtml(f.name)}</a> <span style="color:${MUTED};">(${formatBytes(f.size)}${duration})</span>`;
    })
    .join("<br>");
}

function runLength(meta: EmailMeta): string {
  const sundays = weeksBetween(meta.startSunday, meta.endSunday) + 1;
  return sundays === 1 ? "1 Sunday" : `${sundays} Sundays`;
}

function row(label: string, value: string): string {
  if (!value) return "";
  return `<tr>
    <td style="padding:10px 12px;border-bottom:1px solid #e6e6ec;font:bold 13px ${FONT};color:${NAVY};vertical-align:top;width:150px;">${label}</td>
    <td style="padding:10px 12px;border-bottom:1px solid #e6e6ec;font:14px/1.5 ${FONT};color:#222;vertical-align:top;">${value}</td>
  </tr>`;
}

function notice(message: string): string {
  return `<tr><td colspan="2" style="padding:12px;background:#fdf6d8;border-left:4px solid ${GOLD};font:14px/1.5 ${FONT};color:${NAVY};">${message}</td></tr>`;
}

function layout(heading: string, intro: string, rows: string): string {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f4f4f7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f7;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;">
<tr><td style="background:${NAVY};padding:20px 24px;border-bottom:4px solid ${GOLD};">
<font face="Arial, Helvetica, sans-serif" color="#ffffff" style="font:bold 20px ${FONT};color:#ffffff;">${heading}</font>
</td></tr>
<tr><td style="padding:20px 24px 8px;font:15px/1.6 ${FONT};color:#222;">${intro}</td></tr>
<tr><td style="padding:8px 12px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
</td></tr>
<tr><td style="padding:16px 24px;background:#f9f9fb;font:12px/1.5 ${FONT};color:${MUTED};">Kingsway Community Life Centre · 73 Alness St, Unit 3, Toronto</td></tr>
</table></td></tr></table></body></html>`;
}

function designSummary(input: AnnouncementInput): string {
  if (input.designChoice === "have") return `<strong>Has a design</strong><br>${fileLinks(input.designFiles)}`;
  if (input.designChoice === "none") return "No graphic needed";
  const refs = input.referenceFiles.length ? `<br><br>References:<br>${fileLinks(input.referenceFiles)}` : "";
  return `<strong>Needs a design</strong><br>${text(input.designBrief)}${refs}`;
}

function audioSummary(input: AnnouncementInput): string {
  if (input.audioChoice === "none") return "No voiceover";
  if (input.audioChoice === "recorded" && input.audioFile) {
    return `<strong>Recorded audio</strong><br>${fileLinks([input.audioFile])}`;
  }
  const words = wordCount(input.script ?? "");
  return `<strong>Script</strong> <span style="color:${MUTED};">(${words} words, about ${secondsForWords(words)} s)</span><br><br>${text(input.script)}`;
}

function eventSummary(input: AnnouncementInput): string {
  return [input.eventDate, input.eventTime].filter(Boolean).map((v) => escapeHtml(v ?? "")).join(", ");
}

export function buildMediaEmail(input: AnnouncementInput, meta: EmailMeta): BuiltEmail {
  const movedTag = meta.moved ? " (moved)" : "";
  const subject = `Announcement · ${formatSundayShort(meta.startSunday)}${movedTag} · ${input.ministry} · ${input.title}`;

  const flags = [
    meta.moved
      ? notice(`<strong>Moved a week.</strong> They asked for ${formatSunday(meta.requestedStart)}, but it came in after that Wednesday’s cutoff.`)
      : "",
    meta.eventOutsideRun
      ? notice("<strong>Check dates:</strong> the event date falls outside the Sundays this announcement runs.")
      : "",
  ].join("");

  const link = input.link ? `<a href="${escapeHtml(input.link)}" style="color:${BURGUNDY};">${escapeHtml(input.link)}</a>` : "";
  const contact = [escapeHtml(input.email), escapeHtml(input.phone ?? "")].filter(Boolean).join("<br>");

  const rows = [
    flags,
    row("Runs", `${formatSunday(meta.startSunday)} to ${formatSunday(meta.endSunday)} (${runLength(meta)})`),
    row("From", `${escapeHtml(input.name)}, ${escapeHtml(input.ministry)}`),
    row("Contact", contact),
    row("Title", `<strong>${escapeHtml(input.title)}</strong>`),
    row("What’s happening", text(input.description)),
    row("Event date", eventSummary(input)),
    row("Location", text(input.location)),
    row("Next step", text(input.nextStep)),
    row("Link", link),
    row("Appears on", input.placements.map((p) => PLACEMENTS[p]).join(", ")),
    row("Design", designSummary(input)),
    row("Voiceover", audioSummary(input)),
    row("Notes", text(input.notes)),
  ].join("");

  const intro = `New announcement request from <strong>${escapeHtml(input.name)}</strong>. Reply to this email to reach them directly.`;
  return { subject, html: layout("New announcement request", intro, rows) };
}

export function buildConfirmationEmail(input: AnnouncementInput, meta: EmailMeta): BuiltEmail {
  const subject = `We received your announcement: ${input.title}`;
  const firstName = escapeHtml(input.name.split(/\s+/)[0] ?? input.name);

  const movedNote = meta.moved
    ? notice(
        `You picked ${formatSunday(meta.requestedStart)}, but requests for that Sunday closed Wednesday at 11:59 PM, so yours starts a week later. Want it sooner next time? Send it by the Wednesday before.`,
      )
    : "";

  const rows = [
    movedNote,
    row("Starts", formatSunday(meta.startSunday)),
    row("Last Sunday", `${formatSunday(meta.endSunday)} (${runLength(meta)})`),
    row("Title", escapeHtml(input.title)),
    row("Next step", text(input.nextStep)),
    row("Appears on", input.placements.map((p) => PLACEMENTS[p]).join(", ")),
    row("Design", input.designChoice === "have" ? "You sent a design" : input.designChoice === "need" ? "The media team will design it" : "No graphic"),
    row("Voiceover", input.audioChoice === "script" ? "You sent a script" : input.audioChoice === "recorded" ? "You sent a recording" : "No voiceover"),
  ].join("");

  const intro = `Hi ${firstName}, thanks for sending this in early. The media team has it. We’ll reach out if we need anything else. Placement on Sunday is decided by the media team and the pastors, so where it appears can change.<br><br>Need to change something? Reply to this email.`;
  return { subject, html: layout("Your announcement is in", intro, rows) };
}
