// The weekly digest run: enabled, then the clock, then the week's claim, then
// one email per person with something to read, sent as one batch, then the
// ledger is stamped. Every dependency is injected, so tests never touch the
// network. Never throws.
import type { BatchOutcome, PortalBatchMessage } from "../email/batch";
import { logPortalFailure, logPortalNotice } from "../log";
import { type DigestData, type DigestRecipient, buildDigest } from "./build";
import { type DigestWeek, digestWeek, isDigestTime } from "./week";

export type DigestCounts = { sent: number; failed: number; skipped: number };

export type DigestDeps = {
  enabled(): boolean;
  loadData(week: DigestWeek): Promise<DigestData>;
  recipients(): Promise<DigestRecipient[]>;
  claim(weekStart: string): Promise<boolean>;
  finish(weekStart: string, o: DigestCounts): Promise<void>;
  sendBatch(messages: PortalBatchMessage[], key: string): Promise<BatchOutcome>;
  siteUrl: string;
  /**
   * Test mode: when set, the run sends to this one address only and never
   * claims or finishes the week, so staff still get it once test mode ends.
   * The address is matched against `recipients()`, which holds only approved,
   * confirmed people with the digest on. A portal person who turned the digest
   * off, or isn't approved yet, isn't matched: they get the leadership view,
   * addressed "Hi there,".
   */
  onlyTo?: string | null;
};

export type DigestRunOutcome =
  | { status: "disabled" }
  | { status: "not-time" }
  | { status: "already-sent" }
  | ({ status: "sent"; test?: true } & DigestCounts)
  | { status: "failed" };

/**
 * Test mode: one email to `onlyTo`. A portal person at that address gets their
 * own view; any other address gets the leadership view. No claim, no finish.
 */
async function runTestDigest(week: DigestWeek, deps: DigestDeps, onlyTo: string): Promise<DigestRunOutcome> {
  const [data, people] = await Promise.all([deps.loadData(week), deps.recipients()]);
  const wanted = onlyTo.toLowerCase();
  const person = people.find((p) => p.email.toLowerCase() === wanted) ?? { email: onlyTo, name: "there", leadership: true };
  const email = buildDigest(data, person, deps.siteUrl);
  if (!email) return { status: "sent", sent: 0, failed: 0, skipped: 1, test: true };
  const outcome = await deps.sendBatch([{ ...email, to: onlyTo }], `portal-digest-test/${week.weekStart}`);
  if (outcome.failed > 0) logPortalNotice(`digest test send ${week.weekStart} failed`);
  return { status: "sent", sent: outcome.sent, failed: outcome.failed, skipped: 0, test: true };
}

/**
 * Sends this week's digest once. `force` skips only the clock (the admin's
 * manual send); the claim still stops a second send for the same week. A failure
 * after the claim leaves the week unfinished, which the digest_runs ledger lets a
 * later run take over after 30 minutes.
 */
export async function runWeeklyDigest(now: Date, deps: DigestDeps, opts: { force?: boolean } = {}): Promise<DigestRunOutcome> {
  try {
    if (!deps.enabled()) return { status: "disabled" };
    if (!opts.force && !isDigestTime(now)) return { status: "not-time" };

    const week = digestWeek(now);
    if (deps.onlyTo) return await runTestDigest(week, deps, deps.onlyTo);
    if (!(await deps.claim(week.weekStart))) return { status: "already-sent" };

    const [data, people] = await Promise.all([deps.loadData(week), deps.recipients()]);
    const messages: PortalBatchMessage[] = people.flatMap((person) => {
      const email = buildDigest(data, person, deps.siteUrl);
      return email ? [{ ...email, to: person.email }] : [];
    });
    const skipped = people.length - messages.length;
    const outcome = messages.length > 0 ? await deps.sendBatch(messages, `portal-digest/${week.weekStart}`) : { sent: 0, failed: 0 };
    const counts: DigestCounts = { sent: outcome.sent, failed: outcome.failed, skipped };

    try {
      await deps.finish(week.weekStart, counts);
    } catch (err) {
      // The emails went; only the ledger stamp failed. Report what was sent.
      logPortalFailure("digest finish", err);
    }
    if (counts.failed > 0) logPortalNotice(`digest ${week.weekStart} partly failed: ${counts.failed} of ${messages.length} not sent`);
    return { status: "sent", ...counts };
  } catch (err) {
    logPortalFailure("digest run", err);
    return { status: "failed" };
  }
}
