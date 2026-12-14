// What the digest cron route does at a given moment, and the short alert
// email to the person named in PORTAL_DIGEST_ALERT_EMAIL. Vercel Cron calls
// one route three times on a Monday (11:00, 12:00 and 16:00 UTC): the 7 AM
// Toronto call sends, the late-morning call checks the week went out, and the
// third call (6 AM or 8 AM, depending on daylight saving) does nothing.
// Every dependency is injected. Never throws.
import type { PortalEmailMessage } from "../email/send";
import { button, layout } from "../email/templates";
import { toLocalMs } from "../calendar/zone";
import { logPortalFailure, logPortalNotice } from "../log";
import { type DigestDeps, type DigestRunOutcome, runWeeklyDigest } from "./run";
import { DIGEST_WEEKDAY, digestWeek, isDigestTime } from "./week";

/** 16:00 UTC reads 11 AM in winter (EST) and noon in summer (EDT). */
const MISSED_CHECK_HOURS: readonly number[] = [11, 12];

export type DigestAction = "send" | "check-missed" | "not-time";

/** The route's decision for `now`: send at Monday 7 AM, check late on Monday morning, otherwise nothing. */
export function digestAction(now: Date): DigestAction {
  if (isDigestTime(now)) return "send";
  const local = new Date(toLocalMs(now));
  if (local.getUTCDay() === DIGEST_WEEKDAY && MISSED_CHECK_HOURS.includes(local.getUTCHours())) return "check-missed";
  return "not-time";
}

export type DigestProblem = { kind: "failed" } | { kind: "partial"; sent: number; failed: number; skipped: number } | { kind: "missed" };

/** The problem worth an alert in a run's outcome, or null. */
export function problemFor(outcome: DigestRunOutcome): DigestProblem | null {
  if (outcome.status === "failed") return { kind: "failed" };
  if (outcome.status === "sent" && outcome.failed > 0) {
    return { kind: "partial", sent: outcome.sent, failed: outcome.failed, skipped: outcome.skipped };
  }
  return null;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatWeek = (weekStart: string) => DAY_FORMAT.format(new Date(`${weekStart}T00:00:00Z`));

function headline(problem: DigestProblem): string {
  if (problem.kind === "failed") return "the run failed";
  if (problem.kind === "missed") return "no run by late morning";
  return `${problem.failed} ${problem.failed === 1 ? "email" : "emails"} not sent`;
}

function detail(problem: DigestProblem): string[] {
  if (problem.kind === "failed") return ["The digest run stopped with an error before it finished. Nothing more will go out on its own."];
  if (problem.kind === "missed") {
    return ["This week’s digest hasn’t gone out, and the scheduled run won’t try again.", "Use “Send this week’s digest” on the digest page to send it."];
  }
  return [`Sent: ${problem.sent}`, `Not sent: ${problem.failed}`, `Nothing to send: ${problem.skipped}`];
}

/** The alert email: the problem, the counts and a link to the admin page. No digest content, no recipients. */
export function digestAlert(problem: DigestProblem, weekStart: string, siteUrl: string): { subject: string; html: string; text: string } {
  const week = formatWeek(weekStart);
  const link = `${siteUrl.replace(/\/+$/, "")}/portal/admin/digest`;
  const lines = detail(problem);
  return {
    subject: `KCLC digest: ${headline(problem)} for the week of ${week}`,
    html: layout(
      "Weekly digest",
      `<p style="margin:0 0 12px;">The weekly digest for the week of ${week}: ${headline(problem)}.</p>
${lines.map((l) => `<p style="margin:0 0 8px;">${l}</p>`).join("\n")}
${button(link, "Open the digest page")}`,
    ),
    text: [`The weekly digest for the week of ${week}: ${headline(problem)}.`, "", ...lines, "", `Open the digest page: ${link}`].join("\n"),
  };
}

export type AlertDeps = {
  alertTo: string | null;
  sendAlert(message: PortalEmailMessage): Promise<boolean>;
  siteUrl: string;
};

/** Emails the alert address about `problem`. A missing address or problem sends nothing. Never throws. */
export async function alertDigestProblem(problem: DigestProblem | null, weekStart: string, deps: AlertDeps): Promise<void> {
  if (!problem || !deps.alertTo) return;
  try {
    const sent = await deps.sendAlert({ to: deps.alertTo, ...digestAlert(problem, weekStart, deps.siteUrl) });
    if (!sent) logPortalNotice(`digest alert for ${weekStart} could not be sent`);
  } catch (err) {
    logPortalFailure("digest alert", err);
  }
}

export type WeekRun = { finished: boolean } | null;

export type ScheduleDeps = DigestDeps &
  Omit<AlertDeps, "siteUrl"> & {
    /** This week's ledger row, or null when the week was never claimed. */
    weekRun(weekStart: string): Promise<WeekRun>;
  };

export type ScheduleOutcome = DigestRunOutcome | { status: "on-time" } | { status: "missed" } | { status: "test-mode" };

/** Late Monday morning: alert when the week was never claimed. Sends no digest. */
async function checkMissed(now: Date, deps: ScheduleDeps): Promise<ScheduleOutcome> {
  try {
    if (!deps.enabled()) return { status: "disabled" };
    // Test mode never claims the week, so an unclaimed week means nothing here.
    if (deps.onlyTo) return { status: "test-mode" };
    const { weekStart } = digestWeek(now);
    if (await deps.weekRun(weekStart)) return { status: "on-time" };
    await alertDigestProblem({ kind: "missed" }, weekStart, deps);
    return { status: "missed" };
  } catch (err) {
    logPortalFailure("digest missed-run check", err);
    return { status: "failed" };
  }
}

/** One cron call: send at 7 AM (alerting on failure), check late morning, otherwise not-time. */
export async function runDigestSchedule(now: Date, deps: ScheduleDeps): Promise<ScheduleOutcome> {
  if (digestAction(now) === "check-missed") return checkMissed(now, deps);
  // runWeeklyDigest checks the switch and the clock itself, so "not-time" falls through too.
  const outcome = await runWeeklyDigest(now, deps);
  await alertDigestProblem(problemFor(outcome), digestWeek(now).weekStart, deps);
  return outcome;
}
