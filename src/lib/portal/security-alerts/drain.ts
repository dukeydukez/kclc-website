import "server-only";
import { createHash } from "node:crypto";
import type { Database } from "../database.types";
import { sendPortalEmail } from "../email/send";
import { logPortalFailure } from "../log";
import { createPortalAdminClient } from "../supabase/admin";
import { ALERT_EVENTS, adminAlertEmail, personAlertEmail, type AlertEvent, type AlertFacts } from "./emails";

// Sends queued two-step change alerts (portal.security_alert_outbox,
// migration 20261226000100) to the person and to every other approved super
// admin, one email per recipient. Each email's Resend idempotency key is the
// outbox row id, the audience and a hash of the recipient, nothing else: a
// row retried after a partial send never mails anyone twice within Resend's
// 24 hours, and an admin list that changed between tries only adds or drops
// keys. The person's name comes from the outbox row, frozen when it was
// queued (as is whether they can open a sensitive folder), so a retry's payload matches the first try. Logs carry codes only,
// never names or emails.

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

type RowOutcome = "sent" | "failed" | "nobody";

/** Recipient as a short hash: the key stays per-recipient without putting an address in Resend's logs. */
const recipientKey = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 32);

/** "sent" when every email this row needs went out, "nobody" when there was no one to tell. */
async function sendRow(row: ClaimedRow, send: AlertDrainDeps["send"]): Promise<RowOutcome> {
  if (!isEvent(row.event)) return "failed";
  const facts: AlertFacts = {
    event: row.event,
    factorType: row.factor_type,
    occurredAt: new Date(row.occurred_at),
    personName: row.person_name,
    personEmail: row.person_email,
    personOpensSensitive: row.person_opens_sensitive === true,
  };
  const messages = [];
  const personEmail = personAlertEmail(facts);
  if (personEmail && row.person_email) {
    messages.push({ ...personEmail, to: row.person_email, idempotencyKey: `security-alert:${row.id}:person:${recipientKey(row.person_email)}` });
  }
  const admins = (row.admin_emails ?? []).filter(Boolean);
  if (admins.length > 0) {
    const adminEmail = adminAlertEmail(facts);
    for (const admin of admins) {
      messages.push({ ...adminEmail, to: admin, idempotencyKey: `security-alert:${row.id}:admin:${recipientKey(admin)}` });
    }
  }
  if (messages.length === 0) return "nobody";
  // Every send runs even after one fails, so a retry only repeats what Resend didn't take.
  const results = [];
  for (const message of messages) results.push(await send(message));
  return results.every(Boolean) ? "sent" : "failed";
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
        let outcome: RowOutcome;
        try {
          outcome = await sendRow(row, deps.send);
        } catch (err) {
          // One bad row is retried (and in time recorded as undelivered); the batch goes on.
          logPortalFailure("security alert row", err);
          outcome = "failed";
        }
        const sent = outcome !== "failed";
        const finished = await rpc.rpc("finish_security_alert", {
          p_id: row.id,
          p_sent: sent,
          p_no_recipient: outcome === "nobody",
        });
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
