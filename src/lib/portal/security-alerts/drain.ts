import "server-only";
import type { Database } from "../database.types";
import { sendPortalEmail } from "../email/send";
import { logPortalFailure } from "../log";
import { createPortalAdminClient } from "../supabase/admin";
import { ALERT_EVENTS, adminAlertEmail, personAlertEmail, type AlertEvent, type AlertFacts } from "./emails";

// Sends queued two-step change alerts (portal.security_alert_outbox,
// migration 20261226000100) to the person and to every other approved super
// admin. Each email's Resend idempotency key is the outbox row id plus the
// audience, so a row retried after a partial send never mails anyone twice
// within Resend's 24 hours. Logs carry codes only, never names or emails.

type ClaimedRow = Database["portal"]["Functions"]["claim_security_alerts"]["Returns"][number];

export type AlertDrainCounts = { claimed: number; sent: number; failed: number };

export type AlertDrainDeps = {
  client: () => ReturnType<typeof createPortalAdminClient>;
  send: typeof sendPortalEmail;
  clock: () => number;
};

export const ALERT_BATCH = 20;
/** The route stops claiming after this; one batch of sends fits well inside maxDuration 30 s. */
export const ALERT_DRAIN_BUDGET_MS = 15_000;

const DEFAULT_DEPS: AlertDrainDeps = { client: createPortalAdminClient, send: sendPortalEmail, clock: () => Date.now() };

const isEvent = (value: string): value is AlertEvent => (ALERT_EVENTS as readonly string[]).includes(value);

/** True when every email this row needs went out. A row with nobody to tell counts as sent. */
async function sendRow(row: ClaimedRow, send: AlertDrainDeps["send"]): Promise<boolean> {
  if (!isEvent(row.event)) return false;
  const facts: AlertFacts = {
    event: row.event,
    factorType: row.factor_type,
    occurredAt: new Date(row.occurred_at),
    personName: row.person_name,
    personEmail: row.person_email,
  };
  let ok = true;
  const personEmail = personAlertEmail(facts);
  if (personEmail && row.person_email) {
    ok = (await send({ ...personEmail, to: row.person_email, idempotencyKey: `security-alert:${row.id}:person` })) && ok;
  }
  const admins = (row.admin_emails ?? []).filter(Boolean);
  if (admins.length > 0) {
    ok = (await send({ ...adminAlertEmail(facts), to: admins, idempotencyKey: `security-alert:${row.id}:admins` })) && ok;
  }
  return ok;
}

/** Claims, sends and finishes until the outbox is empty or the budget runs out. Never throws. */
export async function drainSecurityAlerts(
  opts: { budgetMs?: number; deps?: Partial<AlertDrainDeps> } = {},
): Promise<AlertDrainCounts> {
  const deps = { ...DEFAULT_DEPS, ...opts.deps };
  const budget = opts.budgetMs ?? ALERT_DRAIN_BUDGET_MS;
  const started = deps.clock();
  const counts: AlertDrainCounts = { claimed: 0, sent: 0, failed: 0 };
  try {
    const rpc = deps.client().schema("portal");
    while (deps.clock() - started < budget) {
      const { data, error } = await rpc.rpc("claim_security_alerts", { p_limit: ALERT_BATCH });
      if (error) throw error;
      const rows = data ?? [];
      if (rows.length === 0) break;
      counts.claimed += rows.length;
      for (const row of rows) {
        const sent = await sendRow(row, deps.send);
        const finished = await rpc.rpc("finish_security_alert", { p_id: row.id, p_sent: sent });
        if (finished.error) logPortalFailure("security alert finish", finished.error);
        if (sent) counts.sent += 1;
        else counts.failed += 1;
      }
      if (rows.length < ALERT_BATCH) break;
    }
  } catch (err) {
    logPortalFailure("security alert drain", err);
  }
  return counts;
}
