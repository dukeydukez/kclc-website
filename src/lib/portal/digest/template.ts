// Renders the weekly digest as HTML and plain text. Every person-supplied
// string (titles, names, ministry names, key date labels) is escaped here.
import { formatTorontoDate } from "../calendar/format";
import type { MonthTheme } from "../calendar/themes";
import type { KeyDate } from "../calendar/types";
import { torontoMidnight } from "../calendar/zone";
import { DISPLAY_FONT, type PortalEmail, button, layout } from "../email/templates";
import { categoryInfo } from "../forum/categories";
import { escapeHtml } from "../updates/markdown";

export type DigestView = {
  weekStart: string;
  name: string;
  /** `priority` is the event's Manifest priority label, when it has one. */
  events: { eventId: string; title: string; when: string; labels: string[] }[];
  /** Events past the list's limit. */
  moreEvents: number;
  keyDates: KeyDate[];
  updates: { id: string; title: string; ministry: string }[];
  threads: { id: string; title: string; category: string }[];
  /** Prayer & Needs threads: counted, never named. */
  prayerCount: number;
  /** Leadership only, and only when there are some; otherwise null. */
  pendingApprovals: number | null;
  theme: MonthTheme | null;
};

const NAVY = "#131537";
const BURGUNDY = "#6B2640";
const MUTED = "#555566";
const H2 = `margin:28px 0 8px;font-family:${DISPLAY_FONT};font-size:19px;font-weight:normal;color:${BURGUNDY};`;
const LI = "margin:0 0 12px;";
const SMALL = `font-size:14px;color:${MUTED};`;
const LINK = `color:${NAVY};text-decoration:underline;`;
/** A link on its own line: a fixed 24px line plus 10px above and below is a 44px tap target at any font size. */
const BLOCK_LINK = `${LINK}display:inline-block;line-height:24px;padding:10px 0;`;

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "2027-03-15" -> "March 15, 2027". Read as UTC so it never shifts a day. */
const formatDay = (date: string) => DAY_FORMAT.format(new Date(`${date}T00:00:00Z`));
const oneLine = (value: string) => value.replace(/[\r\n\p{Zl}\p{Zp}\u0085]+/gu, " ").trim();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const keyDateLine = (k: KeyDate) => `${formatTorontoDate(torontoMidnight(k.date))}: ${k.label}${k.isBlackout ? " (blackout)" : ""}`;

export const prayerLine = (n: number) => `${plural(n, "new prayer request", "new prayer requests")} in the forum`;
export const pendingLine = (n: number) => `${plural(n, "event", "events")} waiting for approval`;
const MORE = (n: number) => `and ${n} more on the calendar`;
const FOOTER = "You get this because the weekly digest is on for your account.";

type Urls = ReturnType<typeof urls>;

function urls(siteUrl: string) {
  const base = siteUrl.replace(/\/+$/, "");
  return {
    calendar: `${base}/portal/calendar`,
    queue: `${base}/portal/calendar?view=queue`,
    event: (id: string) => `${base}/portal/calendar/${encodeURIComponent(id)}`,
    update: (id: string) => `${base}/portal/updates#post-${encodeURIComponent(id)}`,
    thread: (id: string) => `${base}/portal/forum/${encodeURIComponent(id)}`,
    prayer: `${base}/portal/forum?category=${categoryInfo("prayer").slug}`,
    account: `${base}/portal/account`,
  };
}

const a = (href: string, label: string, style = LINK) => `<a href="${escapeHtml(href)}" style="${style}">${label}</a>`;

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
/**
 * Escaped text with a no-break space between a month and its day, and between a
 * clock time and its AM or PM, so "March / 15" and "7:00 / AM" never split.
 */
const unbroken = (value: string) =>
  escapeHtml(value)
    .replace(new RegExp(`\\b(${MONTHS}) (\\d)`, "g"), "$1&nbsp;$2")
    .replace(/(\d) (AM|PM)\b/g, "$1&nbsp;$2");
/** Escaped text with its last two words joined, so a wrapped line never holds one word alone. */
const keepLastPair = (value: string) => escapeHtml(value.trim()).replace(/ (\S+)$/, "&nbsp;$1");

/** Titles skipped at the start of a name when another word follows: "Pastor Marcus Reid" -> "Marcus". */
const HONORIFIC =
  /^(pastor|rev|reverend|elder|deacon|deaconess|minister|bishop|apostle|evangelist|dr|mr|mrs|ms|miss|sister|brother|sis|bro)\.?$/i;

/**
 * The word after "Hi": the first word of the name, past one leading honorific.
 * Invisible format characters (zero-width spaces, joiners, soft hyphens) are
 * dropped first. A blank name, or a first word ending in a comma ("Smith,
 * Keisha"), gives "there", for "Hi there,".
 */
function greetingName(value: string): string {
  const words = oneLine(value.replace(/\p{Cf}/gu, "")).split(/\s+/).filter(Boolean);
  const first = words.length > 1 && HONORIFIC.test(words[0]) ? words[1] : words[0];
  return !first || first.endsWith(",") ? "there" : first;
}
const nowrap = (html: string) => `<span style="white-space:nowrap">${html}</span>`;
/** "Youth · Manifest Growth": each part unbreakable, the dot glued to the part before it, so a line never starts on "·". */
const labelParts = (parts: string[]) =>
  parts.map((p, i) => nowrap(`${escapeHtml(p)}${i < parts.length - 1 ? "&nbsp;·" : ""}`)).join(" ");

/** The month's theme, directly under the heading in the display serif; the verse only when KCLC has supplied one. */
function themeHtml(theme: MonthTheme): string {
  const verse = theme.verse
    ? `<p style="margin:0 0 16px;${SMALL}"><em>${escapeHtml(theme.verse.text)}</em><br>${escapeHtml(theme.verse.ref)} (KJV)</p>`
    : "";
  return `<p style="margin:0 0 ${theme.verse ? "4px" : "16px"};font-family:${DISPLAY_FONT};font-size:19px;line-height:1.35;color:${NAVY};">${escapeHtml(theme.month)} theme: ${keepLastPair(theme.theme)}</p>${verse}`;
}

function sectionsHtml(v: DigestView, u: Urls): string {
  const out: string[] = [];
  if (v.events.length > 0) {
    const items = v.events.map(
      (e) =>
        `<li style="${LI}">${a(u.event(e.eventId), `<strong>${escapeHtml(e.title)}</strong>`)}<br><span style="${SMALL}">${unbroken(e.when)}</span><br><span style="${SMALL}">${labelParts(e.labels)}</span></li>`,
    );
    const more = v.moreEvents > 0 ? `<p style="margin:0;${SMALL}">${a(u.calendar, MORE(v.moreEvents), BLOCK_LINK)}</p>` : "";
    out.push(`<h2 style="${H2}">The week ahead</h2><ul style="padding-left:20px;margin:0;">${items.join("")}</ul>${more}`);
  }
  if (v.keyDates.length > 0) {
    // The date holds together; a long label wraps between its words, and "(blackout)" stays on its last word's line.
    const items = v.keyDates.map(
      (k) => `<li style="${LI}">${nowrap(`${unbroken(formatTorontoDate(torontoMidnight(k.date)))}:`)} ${escapeHtml(k.label)}${k.isBlackout ? "&nbsp;(blackout)" : ""}</li>`,
    );
    out.push(`<h2 style="${H2}">Key dates</h2><ul style="padding-left:20px;margin:0;">${items.join("")}</ul>`);
  }
  if (v.updates.length > 0) {
    const items = v.updates.map(
      (p) => `<li style="${LI}">${a(u.update(p.id), `<strong>${escapeHtml(p.title)}</strong>`)}<br><span style="${SMALL}">${escapeHtml(p.ministry)}</span></li>`,
    );
    out.push(`<h2 style="${H2}">Updates</h2><ul style="padding-left:20px;margin:0;">${items.join("")}</ul>`);
  }
  if (v.threads.length > 0 || v.prayerCount > 0) {
    const items = v.threads.map(
      (t) => `<li style="${LI}">${a(u.thread(t.id), `<strong>${escapeHtml(t.title)}</strong>`)}<br><span style="${SMALL}">${escapeHtml(t.category)}</span></li>`,
    );
    const prayer = v.prayerCount > 0 ? `<p style="margin:0 0 12px;">${a(u.prayer, prayerLine(v.prayerCount), BLOCK_LINK)}</p>` : "";
    const list = items.length > 0 ? `<ul style="padding-left:20px;margin:0;">${items.join("")}</ul>` : "";
    out.push(`<h2 style="${H2}">New in the forum</h2>${list}${prayer}`);
  }
  if (v.pendingApprovals !== null) {
    out.push(`<h2 style="${H2}">Waiting for you</h2><p style="margin:0;">${a(u.queue, pendingLine(v.pendingApprovals), BLOCK_LINK)}</p>`);
  }
  return out.join("\n");
}

function sectionsText(v: DigestView, u: Urls): string[] {
  const out: string[] = [];
  if (v.events.length > 0) {
    out.push("", "The week ahead");
    for (const e of v.events) out.push(`- ${oneLine(e.title)}`, `  ${e.when} (${e.labels.map(oneLine).join(" · ")})`, `  ${u.event(e.eventId)}`);
    if (v.moreEvents > 0) out.push(`${MORE(v.moreEvents)}: ${u.calendar}`);
  }
  if (v.keyDates.length > 0) {
    out.push("", "Key dates", ...v.keyDates.map((k) => oneLine(keyDateLine(k))));
  }
  if (v.updates.length > 0) {
    out.push("", "Updates");
    for (const p of v.updates) out.push(`- ${oneLine(p.title)}`, `  ${oneLine(p.ministry)}: ${u.update(p.id)}`);
  }
  if (v.threads.length > 0 || v.prayerCount > 0) {
    out.push("", "New in the forum");
    for (const t of v.threads) out.push(`- ${oneLine(t.title)}`, `  ${t.category}: ${u.thread(t.id)}`);
    if (v.prayerCount > 0) out.push(`${prayerLine(v.prayerCount)}: ${u.prayer}`);
  }
  if (v.pendingApprovals !== null) {
    out.push("", "Waiting for you", `${pendingLine(v.pendingApprovals)}: ${u.queue}`);
  }
  return out;
}

/** The digest email for one person's view of the week. */
export function renderDigest(v: DigestView, siteUrl: string): PortalEmail {
  const u = urls(siteUrl);
  const day = formatDay(v.weekStart);
  const name = greetingName(v.name);
  const theme = v.theme;

  const html = layout(
    `Your week at Kingsway`,
    `${theme ? themeHtml(theme) : ""}
<p style="margin:0 0 8px;">Hi ${escapeHtml(name)},</p>
<p style="margin:0 0 16px;">Here’s what’s coming up for the week of ${unbroken(day)}.</p>
${sectionsHtml(v, u)}
${button(u.calendar, "Open the calendar")}
<p style="font-size:13px;color:${MUTED};">${FOOTER} ${a(u.account, "Turn it off in My account")}.</p>`,
  );

  const themeText = theme
    ? [`${theme.month} theme: ${theme.theme}`, ...(theme.verse ? [theme.verse.text, `${theme.verse.ref} (KJV)`] : [])]
    : [];
  const text = [
    `Hi ${name},`,
    "",
    `Here’s what’s coming up for the week of ${day}.`,
    ...(themeText.length > 0 ? ["", ...themeText] : []),
    ...sectionsText(v, u),
    "",
    `${FOOTER} Turn it off in My account: ${u.account}`,
  ].join("\n");

  return { subject: `This week at Kingsway: ${day}`, html, text };
}
