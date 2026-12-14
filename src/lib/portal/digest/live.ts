import "server-only";
import { expandOccurrences } from "../calendar/occurrences";
import { seriesReachingFilter } from "../calendar/series-filter";
import { PRIORITY_LABELS } from "../calendar/view";
import type { EventSeries } from "../calendar/types";
import { DAY_MS, localDateString } from "../calendar/zone";
import type { ChurchRole, Tables } from "../database.aliases";
import { sendPortalBatch } from "../email/batch";
import { sendPortalEmail } from "../email/send";
import { digestAlertEmail, digestEnabled, digestOnlyTo, portalEnv } from "../env";
import { logPortalNotice } from "../log";
import { createPortalAdminClient } from "../supabase/admin";
import { type DigestData, type DigestEvent, type DigestRecipient, digestSince } from "./build";
import type { DigestRunSummary } from "./preview";
import type { DigestDeps } from "./run";
import type { ScheduleDeps } from "./schedule";
import type { DigestWeek } from "./week";

// The digest's service-role reads. RLS doesn't filter these, so each query
// narrows itself: confirmed events only, threads that aren't removed, and
// only people who are approved, confirmed and have the digest on. buildDigest
// filters again (visibility, status, Prayer & Needs) per recipient.

/** Far more series than a church calendar holds; expansion is capped separately. */
const EVENT_SERIES_LIMIT = 500;
const UPDATE_READ_LIMIT = 100;
const THREAD_READ_LIMIT = 200;
const RECIPIENT_LIMIT = 5000;
const LEADERSHIP: readonly ChurchRole[] = ["super_admin", "admin", "leadership"];

const EVENT_COLUMNS = "id, title, starts_at, ends_at, all_day, recurrence, recurrence_until, status, visibility, ministry_id, priority";

type RawEvent = Pick<
  Tables<"events">,
  "id" | "title" | "starts_at" | "ends_at" | "all_day" | "recurrence" | "recurrence_until" | "status" | "visibility" | "ministry_id" | "priority"
>;

function toSeries(e: RawEvent): EventSeries {
  return {
    id: e.id,
    title: e.title,
    startsAt: new Date(e.starts_at),
    endsAt: new Date(e.ends_at),
    allDay: e.all_day,
    recurrence: e.recurrence,
    recurrenceUntil: e.recurrence_until,
    locationBookable: false,
    status: e.status,
    visibility: e.visibility,
    ministryId: e.ministry_id,
    supportTeams: [],
  };
}

/** A read error becomes a throw carrying only the code; runWeeklyDigest logs it and reports failed. */
function check<T extends { error: unknown }>(where: string, result: T): T {
  if (result.error) {
    const code = (result.error as { code?: string }).code ?? "unknown";
    throw Object.assign(new Error(`digest ${where} read failed`), { code });
  }
  return result;
}

async function loadData(week: DigestWeek): Promise<DigestData> {
  const db = createPortalAdminClient();
  const since = digestSince(week.weekStart).toISOString();
  const nextWeekStart = localDateString(Date.parse(`${week.weekStart}T00:00:00Z`) + 7 * DAY_MS);

  const [events, ministries, keyDates, posts, threads, pending] = await Promise.all([
    db
      .from("events")
      .select(EVENT_COLUMNS)
      .eq("status", "confirmed")
      .lt("starts_at", week.to.toISOString())
      .or(seriesReachingFilter(week.from))
      .order("starts_at")
      .limit(EVENT_SERIES_LIMIT),
    db.from("ministries").select("id, name"),
    db.from("key_dates").select("date, label, is_blackout").gte("date", week.weekStart).lt("date", nextWeekStart).order("date"),
    db
      .from("posts")
      .select("id, title, ministry_id, created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(UPDATE_READ_LIMIT),
    db
      .from("forum_threads")
      .select("id, title, category, created_at")
      .is("removed_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(THREAD_READ_LIMIT),
    db.from("events").select("id", { count: "exact", head: true }).eq("status", "proposed"),
  ]);
  for (const [where, r] of [
    ["events", events],
    ["ministries", ministries],
    ["key dates", keyDates],
    ["posts", posts],
    ["threads", threads],
    ["pending", pending],
  ] as const) {
    check(where, r);
  }

  const eventRows = (events.data ?? []) as RawEvent[];
  if (eventRows.length >= EVENT_SERIES_LIMIT) logPortalNotice(`digest events hit the ${EVENT_SERIES_LIMIT}-series cap; later series may be missing`);
  const names = new Map((ministries.data ?? []).map((m) => [m.id, m.name] as const));
  const ministryName = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  const priorities = new Map(eventRows.map((e) => [e.id, e.priority ? PRIORITY_LABELS[e.priority] : null] as const));

  const occurrences: DigestEvent[] = eventRows
    .flatMap((e) => expandOccurrences(toSeries(e), week.from, week.to).occurrences)
    .map((o) => ({ ...o, ministryName: ministryName(o.ministryId), priority: priorities.get(o.eventId) ?? null }));

  return {
    ...week,
    events: occurrences,
    keyDates: (keyDates.data ?? []).map((k) => ({ date: k.date, label: k.label, isBlackout: k.is_blackout })),
    updates: (posts.data ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      ministryName: ministryName(p.ministry_id),
      createdAt: new Date(p.created_at),
    })),
    threads: (threads.data ?? []).map((t) => ({ id: t.id, title: t.title, category: t.category, createdAt: new Date(t.created_at) })),
    pendingApprovals: pending.count ?? 0,
  };
}

async function recipients(): Promise<DigestRecipient[]> {
  const result = await createPortalAdminClient()
    .from("profiles")
    .select("email, full_name, church_role")
    .eq("status", "approved")
    .eq("email_confirmed", true)
    .eq("email_digest", true)
    .limit(RECIPIENT_LIMIT);
  check("recipients", result);
  const rows = (result.data ?? []) as Pick<Tables<"profiles">, "email" | "full_name" | "church_role">[];
  if (rows.length >= RECIPIENT_LIMIT) logPortalNotice("digest recipient limit reached");
  const seen = new Set<string>();
  return rows.flatMap((r) => {
    const email = (r.email ?? "").trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) return [];
    seen.add(key);
    return [{ email, name: r.full_name, leadership: LEADERSHIP.includes(r.church_role) }];
  });
}

async function claim(weekStart: string): Promise<boolean> {
  const { data, error } = await createPortalAdminClient().schema("portal").rpc("claim_digest_week", { p_week: weekStart });
  check("claim", { error });
  return data === true;
}

async function finish(weekStart: string, o: { sent: number; failed: number; skipped: number }): Promise<void> {
  const { error } = await createPortalAdminClient()
    .schema("portal")
    .rpc("finish_digest_week", { p_week: weekStart, p_sent: o.sent, p_failed: o.failed, p_skipped: o.skipped });
  check("finish", { error });
}

/** This week's ledger row as the admin page shows it. */
export type DigestWeekRun = DigestRunSummary;

/** This week's digest_runs row, or null when the week was never claimed. Throws on a read error. */
export async function weekRun(weekStart: string): Promise<DigestWeekRun | null> {
  const result = await createPortalAdminClient()
    .schema("portal")
    .from("digest_runs")
    .select("finished_at, sent, failed, skipped")
    .eq("week_start", weekStart)
    .maybeSingle();
  check("week run", result);
  const row = result.data;
  if (!row) return null;
  return { finished: row.finished_at !== null, finishedAt: row.finished_at, sent: row.sent, failed: row.failed, skipped: row.skipped };
}

/** The site URL, or "" when the portal environment is incomplete (every read then fails first). */
function siteUrl(): string {
  try {
    return portalEnv().siteUrl;
  } catch {
    return "";
  }
}

/** Live dependencies for runWeeklyDigest. Server-only: uses the service-role client. */
export function liveDigestDeps(): DigestDeps {
  return {
    enabled: digestEnabled,
    loadData,
    recipients,
    claim,
    finish,
    sendBatch: (messages, key) => sendPortalBatch(messages, key),
    siteUrl: siteUrl(),
    onlyTo: digestOnlyTo(),
  };
}

/** Live dependencies for the cron route: the digest run, the ledger read and the alert email. */
export function liveScheduleDeps(): ScheduleDeps {
  return { ...liveDigestDeps(), weekRun, alertTo: digestAlertEmail(), sendAlert: sendPortalEmail };
}
