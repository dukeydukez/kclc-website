import { Resend } from "resend";
import { portalEnv } from "../env";

/** Emails per Resend batch call. Resend allows up to 100; 50 keeps each call small. */
export const BATCH_SIZE = 50;

/** One message for one person. A batch never puts several people on one email. */
export type PortalBatchMessage = { to: string; subject: string; html: string; text: string };
export type BatchOutcome = { sent: number; failed: number };

/** Splits a list into runs of `size`, without changing it. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

/**
 * Sends one email per message through resend.batch.send, BATCH_SIZE at a time.
 * Never throws: a missing key, a refused batch or a network failure counts
 * that batch as failed and is logged, and the remaining batches still go.
 * Each batch carries `<idempotencyKey>/<index>` so a retry can't double-send.
 */
export async function sendPortalBatch(messages: readonly PortalBatchMessage[], idempotencyKey: string): Promise<BatchOutcome> {
  if (messages.length === 0) return { sent: 0, failed: 0 };
  let env: ReturnType<typeof portalEnv>;
  try {
    env = portalEnv();
  } catch {
    console.error("[portal email] batch skipped: portal environment is incomplete");
    return { sent: 0, failed: messages.length };
  }
  if (!env.resendKey) {
    console.warn("[portal email] batch skipped: PORTAL_RESEND_API_KEY is not set", { count: messages.length });
    return { sent: 0, failed: messages.length };
  }

  const resend = new Resend(env.resendKey);
  const batches = chunk(messages, BATCH_SIZE);
  let sent = 0;
  for (const [index, batch] of batches.entries()) {
    const payload = batch.map((m) => ({ from: env.emailFrom, to: [m.to], subject: m.subject, html: m.html, text: m.text }));
    try {
      const { error } = await resend.batch.send(payload, { idempotencyKey: `${idempotencyKey}/${index}` });
      if (error) {
        console.error(`[portal email] batch ${index + 1} of ${batches.length} rejected`, error.name, { count: batch.length });
        continue;
      }
      sent += batch.length;
    } catch (err) {
      console.error(`[portal email] batch ${index + 1} of ${batches.length} unreachable`, err instanceof Error ? err.name : "unknown", {
        count: batch.length,
      });
    }
  }
  return { sent, failed: messages.length - sent };
}
