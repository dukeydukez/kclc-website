// Pure shaping for the printable month: what each grid cell says, and the
// agenda's notes with the month's repeats pulled out. The .ics file keeps every
// event's full notes; only the printout is shortened.
import { type ExportEvent, type MonthExport, gridDayEvents } from "./month-export";

/** "(6 am)" and the like inside a title: the grid already shows the time. */
const TIME_IN_TITLE = /\s*\(\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)\s*\)/gi;
const PRAYER = /^(morning|midday|evening) prayer\b/i;
const PRAYER_KINDS = 3;
/** A start time the roster itself doubts. "End time is approximate" doesn't count: the start is known. */
const UNCONFIRMED = /(?:^|[.!?]\s+)(?:confirm the time|time is approximate|time tbc)\b/i;
const PREACHING = /^Preaching:\s*([^(\n]+?)\s*(?:\(|$)/m;
const BIRTHDAY_TITLE = /^birthdays?:/i;
/** "Worship leader: Dale": a short role label, no digits (so "prayer 9:45 am:" isn't one). */
const ROLE_LINE = /^([A-Z][A-Za-z' -]{1,30}):\s+(\S.*)$/;
const LEADING = /^Leading:\s*(.+?)\.?$/;
/** A sentence in 3 or more events' notes prints once for the month. */
export const REPEAT_THRESHOLD = 3;

/** A trailing "(…)" in a title, closed or cut off: "KLWA rehearsal (Kingsway Levitical Worship Arts)". */
const TRAILING_PAREN = /\s*\([^()]*\)?\s*$/;
/** A grid title runs to about three lines at most; past that it stops at a word. */
const GRID_TITLE_MAX = 56;

/** Cut at the last whole word that fits, never inside a word or after an open bracket. */
export function shortenAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1).replace(/\s+\S*$/, "");
  return `${cut.replace(/[\s(:,·–-]+$/, "")}…`;
}

/** The title as the grid shows it: no time in brackets (the time is beside it), no trailing aside, at most about three lines. */
export const gridTitle = (title: string) => shortenAtWord(title.replace(TIME_IN_TITLE, "").replace(TRAILING_PAREN, "").trim(), GRID_TITLE_MAX);

const SMART_RULES: readonly [RegExp, string][] = [
  [/(^|[\s([{“‘–-])"/g, "$1“"],
  [/"/g, "”"],
  [/(^|[\s([{“–-])'(?=\S)/g, "$1‘"],
  [/'/g, "’"],
];
/** Curly quotes for print: ' becomes ’ (or ‘ opening a quote), " becomes “ or ”. Display only; the stored text keeps what was typed. */
export const smartQuotes = (text: string) => SMART_RULES.reduce((t, [re, to]) => t.replace(re, to), text);

const PROSE_TIME = /\b(\d{1,2})(?::([0-5]\d))?\s?([ap])(?:\.m\.|m(?![a-z]))/gi;
/** "6 am", "9:45 am", "10pm" in prose become "6 AM", "9:45 AM", "10 PM", matching the time column. Display only. */
export const proseTimes = (text: string) =>
  text.replace(PROSE_TIME, (_, h: string, m: string | undefined, ap: string) => `${h}${m && m !== "00" ? `:${m}` : ""}\u00a0${ap.toUpperCase()}M`);

/** All print text: verse dashes, times in the time column's style, curly quotes. */
export const printText = (text: string) => smartQuotes(proseTimes(verseDashes(text)));
export const isBirthdayTitle = (title: string) => BIRTHDAY_TITLE.test(title);
export const unconfirmedTime = (e: Pick<ExportEvent, "allDay" | "notes">) => !e.allDay && UNCONFIRMED.test(e.notes ?? "");
export const preachingOf = (notes: string | null) => PREACHING.exec(notes ?? "")?.[1]?.trim() || null;
/** Bible references take an en dash: "Habakkuk 2:2-3" becomes "Habakkuk 2:2–3". */
export const verseDashes = (text: string) => text.replace(/(\d+:\d+)-(\d+)/g, "$1–$2");

export type CellLine = {
  key: string;
  time?: string;
  text: string;
  /** A second, quieter line: "Preaching: Pastor Brown" under a service. */
  sub?: string;
  proposed: boolean;
  leadershipOnly: boolean;
  unconfirmed: boolean;
  more?: boolean;
};

// Page 1's geometry, in points, for US Letter landscape at 0.4in margins (print.css).
// Measured from the January 2027 render; sizes follow PrintCalendar, RunningBand
// and PrintMonthGrid, so keep them in step.
const PAGE_CONTENT_PT = (8.5 - 0.8) * 72;
const HEADER_PT = 56; // logo and title, the staff-only line, the gold rule and its gap
const BAND_HEADING_PT = 12; // "Running this month" and the gap under the band
const BAND_ROW_PT = 12.5; // one row of the three-column band at 9pt
const BAND_COLUMNS = 3;
const WEEKDAY_ROW_PT = 13;
const KEY_PT = 15; // the legend under the grid
const SAFETY_PT = 0; // the estimates below already over-count: on the January render, 12pt still left ~40pt empty under the key
/** Each cell's padding and border, and the gaps between entries. */
const ROW_OVERHEAD_PT = 8;
/** One 9pt line at 1.15 leading. */
const LINE_PT = 9 * 1.15;
/** The 28pt day numeral is about three lines tall: a week is never shorter. */
export const NUMERAL_LINES = 3;
/** Characters per line at 9pt: the cell's full width, and beside a one- or two-digit numeral. */
const FULL_CHARS = 26;
const besideChars = (day: number) => (day < 10 ? 21 : 16);
/** The unbreakable head is bold, so it fits in fewer characters than plain text beside the numeral (the January render: "9:45 AM Sunday" fell below "24"). */
const headChars = (day: number) => (day < 10 ? 17 : 12);

/** Grid lines page 1 holds once the header, the running band, the weekday row, the key and each week's padding are counted. */
export function pageOneCapacity(weeks: number, bandItems: number): number {
  const band = bandItems === 0 ? 0 : BAND_HEADING_PT + Math.ceil(bandItems / BAND_COLUMNS) * BAND_ROW_PT;
  const free = PAGE_CONTENT_PT - HEADER_PT - band - WEEKDAY_ROW_PT - KEY_PT - SAFETY_PT - weeks * ROW_OVERHEAD_PT;
  return Math.max(weeks * NUMERAL_LINES, Math.floor(free / LINE_PT));
}

/** Where a run of text ends, from line y: beside the numeral for its first lines, the full width after. */
function consume(length: number, y: number, beside: number): number {
  const width = y < NUMERAL_LINES ? beside : FULL_CHARS;
  return length <= width ? y + 1 : consume(length - width, y + 1, beside);
}

const marksOf = (l: CellLine) => `${l.proposed ? "P " : ""}${l.leadershipOnly ? "L " : ""}${l.time ? `${l.time} ` : ""}`;

/** Whether an entry's marks, time and first word fit together beside the numeral. If not, the line breaks after the time. */
export function headFits(l: CellLine, day: number): boolean {
  return marksOf(l).length + (l.text.split(" ")[0] ?? "").length <= headChars(day);
}

/**
 * Lines a cell's entries take, the numeral included. Text always starts beside
 * the numeral, narrower there; an entry whose time and first word won't fit
 * beside it puts the time on a line of its own and runs the title on below.
 */
export function cellHeight(entries: readonly CellLine[], day: number): number {
  const beside = besideChars(day);
  const used = entries.reduce((y, l) => {
    const marks = marksOf(l);
    const title = headFits(l, day) ? consume(marks.length + l.text.length, y, beside) : consume(l.text.length, y + 1, beside);
    return l.sub ? consume(l.sub.length, title, beside) : title;
  }, 0);
  return Math.max(NUMERAL_LINES, used);
}

const dayOf = (date: string) => Number(date.slice(8, 10));
/** A time never breaks across lines: "6 AM", not "6" then "AM". */
const keepTime = (time: string) => time.replace(/ /g, "\u00a0");
/** "6 AM · 12 PM · 6 PM" may break after the first time only, so "· 6 PM" never sits alone. */
const foldTimes = (times: readonly string[]) =>
  times.length < 2 ? (times[0] ?? "") : `${times.slice(0, -2).map((t) => `${t} · `).join("")}${times.slice(-2).join("\u00a0·\u00a0")}`;

function eventLine(e: ExportEvent): CellLine {
  const unconfirmed = unconfirmedTime(e);
  const preaching = preachingOf(e.notes);
  return {
    key: e.key,
    time: unconfirmed ? `${e.gridTime}?` : e.gridTime,
    text: gridTitle(e.title),
    ...(preaching ? { sub: `Preaching: ${preaching}` } : {}),
    proposed: e.status === "proposed",
    leadershipOnly: e.leadershipOnly,
    unconfirmed,
  };
}

/** Morning, midday and evening prayer on one day become one line: "Prayer 6 AM · 12 PM · 6 PM". */
function collapsePrayer(events: readonly ExportEvent[], date: string): CellLine[] {
  const prayers = events.filter((e) => !e.allDay && PRAYER.test(gridTitle(e.title)));
  const kinds = new Set(prayers.map((e) => PRAYER.exec(gridTitle(e.title))?.[1].toLowerCase()));
  if (kinds.size < PRAYER_KINDS) return events.map(eventLine);
  const merged: CellLine = {
    key: `prayer-${date}`,
    text: `Prayer ${foldTimes(prayers.map((e) => keepTime(e.gridTime)))}`,
    proposed: prayers.some((e) => e.status === "proposed"),
    leadershipOnly: prayers.some((e) => e.leadershipOnly),
    unconfirmed: prayers.some(unconfirmedTime),
  };
  const first = events.indexOf(prayers[0]);
  const rest = events.filter((e) => !prayers.includes(e)).map(eventLine);
  return [...rest.slice(0, first), merged, ...rest.slice(first)];
}

function allLines(exp: MonthExport, date: string): CellLine[] {
  const people = exp.birthdays
    .filter((b) => b.date === date)
    .map((b): CellLine => ({ key: b.key, text: `Birthday: ${b.title}`, proposed: false, leadershipOnly: false, unconfirmed: false }));
  return [...people, ...collapsePrayer(gridDayEvents(exp.events, date), date)];
}

const cellNeed = (exp: MonthExport, date: string) => cellHeight(allLines(exp, date), dayOf(date));

/**
 * Each week's line budget, out of what page 1 really holds (pageOneCapacity).
 * Every week gets an even share, but never more than its busiest day needs.
 * What quiet weeks leave goes to the weeks that need more, smallest shortfall
 * first, so as many days as possible print whole. A day over its week's
 * budget ends with "+N more · day by day".
 */
/** "+N more" as a cell's last line, sized for the estimate (the count never changes its width much). */
const moreLine = (n: number): CellLine => ({ key: "more", text: `+${n} more · day by day`, proposed: false, leadershipOnly: false, unconfirmed: false, more: true });

const isSunday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() === 0;
const SERVICE = /\bservice\b/i;
/** A Sunday's service: the entry with a preacher line, or one titled "service". */
const isService = (l: CellLine) => Boolean(l.sub) || SERVICE.test(l.text);
const isAllDay = (l: CellLine) => l.time === "All day";

/**
 * Lines a day needs to show at least its first event plus "+N more", so a cell
 * never shows only "+N more". On a Sunday that first event is the service,
 * preacher line included; on other days it's the first entry, without one.
 */
function firstEventNeed(exp: MonthExport, date: string): number {
  const all = allLines(exp, date);
  const service = isSunday(date) ? all.find(isService) : undefined;
  const [head] = all;
  if (!head) return NUMERAL_LINES;
  const { sub: _sub, ...bare } = head;
  const first = service ?? bare;
  const others = all.length - 1;
  return cellHeight(others > 0 ? [first, moreLine(others)] : [first], dayOf(date));
}

export function rowBudgets(exp: MonthExport, bandItems: number): number[] {
  const capacity = pageOneCapacity(exp.weeks.length, bandItems);
  const share = Math.max(NUMERAL_LINES, Math.floor(capacity / Math.max(1, exp.weeks.length)));
  const inMonth = (week: MonthExport["weeks"][number]) => week.filter((d) => d.inMonth);
  const needs = exp.weeks.map((week) => Math.max(NUMERAL_LINES, ...inMonth(week).map((d) => cellNeed(exp, d.date))));
  // The floor wins over the even share: a week always fits each day's first event, even if page 1 runs a little fuller.
  const floors = exp.weeks.map((week) => Math.max(NUMERAL_LINES, ...inMonth(week).map((d) => firstEventNeed(exp, d.date))));
  const first = needs.map((need, w) => Math.min(need, Math.max(share, floors[w])));
  const spare = Math.max(0, capacity - first.reduce((a, b) => a + b, 0));
  const order = needs.map((need, w) => ({ w, short: need - first[w] })).filter((x) => x.short > 0).sort((a, b) => a.short - b.short || a.w - b.w);
  const { extra } = order.reduce(
    (acc, { w, short }) => {
      const give = Math.min(short, acc.left);
      return { extra: new Map(acc.extra).set(w, give), left: acc.left - give };
    },
    { extra: new Map<number, number>(), left: spare },
  );
  return first.map((b, w) => b + (extra.get(w) ?? 0));
}

/** One grid cell: birthdays, then the day's events, cut to the budget (in lines, numeral included) with "+N more". */
export function cellLines(exp: MonthExport, date: string, budget: number): CellLine[] {
  const full = allLines(exp, date);
  const day = dayOf(date);
  if (cellHeight(full, day) <= budget) return full;
  if (isSunday(date)) return sundayLines(full, day, budget);
  // Short of room, the "Preaching:" lines go before any event does.
  const all = full.map(({ sub: _sub, ...l }) => l);
  if (cellHeight(all, day) <= budget) return all;
  const { shown } = all.reduce(
    (acc, l) => (acc.full || cellHeight([...acc.shown, l, moreLine(9)], day) > budget ? { ...acc, full: true } : { shown: [...acc.shown, l], full: false }),
    { shown: [] as CellLine[], full: false },
  );
  return [...shown, moreLine(all.length - shown.length)];
}

/**
 * A Sunday over its budget keeps the service with its preacher, then timed
 * events and the rest, and sends all-day items to "+N more" first. What stays
 * prints in the day's usual order.
 */
function sundayLines(full: readonly CellLine[], day: number, budget: number): CellLine[] {
  const rank = (l: CellLine) => (isService(l) ? 0 : isAllDay(l) ? 2 : 1);
  const priority = [...full].sort((a, b) => rank(a) - rank(b));
  const inOrder = (kept: ReadonlySet<CellLine>) => full.filter((l) => kept.has(l));
  const { kept } = priority.reduce(
    (acc, l) => {
      if (acc.full) return acc;
      const next = new Set(acc.kept).add(l);
      return cellHeight([...inOrder(next), moreLine(9)], day) > budget ? { ...acc, full: true } : { kept: next, full: false };
    },
    { kept: new Set<CellLine>(), full: false },
  );
  return [...inOrder(kept), moreLine(full.length - kept.size)];
}

export type NoteLine = { label?: string; text: string };
export type PrintNotes = {
  /** Sentences said in 3 or more events, printed once at the top of the agenda, each with the kind of event it belongs to. */
  common: NoteLine[];
  /** "From the January roster." said across the month: printed once as the agenda's source line, "January roster from the church office." */
  source?: string;
  /** Each event's notes without those sentences, split into lines with role labels. */
  byKey: ReadonlyMap<string, NoteLine[]>;
};

const sentencesOf = (line: string) => line.split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean);
/** Only plain sentences move: anything with a label, a number or a word about the time (a caveat) is the event's own. */
const movable = (s: string) => !/[:\d]|\btime\b|\bTBC\b/i.test(s);

function leaderNamed(sentence: string, title: string): boolean {
  const name = LEADING.exec(sentence)?.[1];
  return Boolean(name && title.includes(name));
}

/** The kind of event a title names: "Morning prayer (6 am): Elder Oakley" is "Morning prayer". Every prayer slot is "Daily prayer". */
function seriesOf(title: string): string {
  const stem = (title.split(":")[0] ?? title).replace(TIME_IN_TITLE, "").trim();
  return PRAYER.test(stem) ? "Daily prayer" : stem;
}

/** "From the January roster.": where the month's entries came from, not a note about any of them. */
const SOURCE = /^From the ([A-Z][a-z]+) roster\.?$/;

/** Past this many kinds of event, a repeated sentence is about the month itself and prints without a label. */
const MAX_LABELLED_SERIES = 3;

const joinNames = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Repeated sentences grouped under the kinds of event they came from, in first-seen order. */
function monthNotes(common: readonly string[], series: ReadonlyMap<string, readonly string[]>): NoteLine[] {
  const labelOf = (s: string) => {
    const names = series.get(s) ?? [];
    return names.length > MAX_LABELLED_SERIES ? undefined : joinNames(names);
  };
  const groups = common.reduce((acc, s) => {
    const label = labelOf(s);
    const key = label ?? "";
    const prev = acc.get(key);
    return new Map(acc).set(key, { label, texts: [...(prev?.texts ?? []), printText(s)] });
  }, new Map<string, { label?: string; texts: string[] }>());
  return [...groups.values()].map(({ label, texts }) => (label ? { label, text: texts.join(" ") } : { text: texts.join(" ") }));
}

/** The agenda's notes: repeats pulled up to the month, "Leading: X" dropped when the title names X, role labels split out. */
export function printNotes(events: readonly ExportEvent[]): PrintNotes {
  const sentences = (e: ExportEvent) => new Set((e.notes ?? "").split("\n").flatMap(sentencesOf).filter(movable));
  const seen = events.reduce((acc, e) => {
    return [...sentences(e)].reduce((m, s) => new Map(m).set(s, (m.get(s) ?? 0) + 1), acc);
  }, new Map<string, number>());
  const series = events.reduce((acc, e) => {
    const name = seriesOf(e.title);
    return [...sentences(e)].reduce((m, s) => {
      const names = m.get(s) ?? [];
      return names.includes(name) ? m : new Map(m).set(s, [...names, name]);
    }, acc);
  }, new Map<string, readonly string[]>());
  const repeated = [...seen].filter(([, n]) => n >= REPEAT_THRESHOLD).map(([s]) => s);
  const sourceMonth = repeated.map((s) => SOURCE.exec(s)?.[1]).find(Boolean);
  const common = repeated.filter((s) => !SOURCE.test(s));
  const drop = new Set(repeated);
  const byKey = new Map(
    events.map((e): [string, NoteLine[]] => [
      e.key,
      (e.notes ?? "")
        .split("\n")
        .map((line) =>
          sentencesOf(line)
            .filter((s) => !drop.has(s) && !leaderNamed(s, e.title))
            .join(" "),
        )
        .filter((line) => line.trim())
        .map((line) => {
          const role = ROLE_LINE.exec(line);
          return role ? { label: role[1], text: printText(role[2]) } : { text: printText(line) };
        }),
    ]),
  );
  return { common: monthNotes(common, series), byKey, ...(sourceMonth ? { source: `${sourceMonth} roster from the church office.` } : {}) };
}
