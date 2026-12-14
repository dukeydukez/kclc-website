import { Resend } from "resend";
import { portalEnv } from "../env";

export type PortalEmailMessage = {
  to: string | readonly string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Resend's Idempotency-Key: a repeat with the same key and payload within 24 hours isn't sent again. */
  idempotencyKey?: string;
};

/**
 * Sends portal email through Resend from PORTAL_EMAIL_FROM. Never throws:
 * returns false and logs when the key is missing or the send fails, so an
 * email problem can't break the flow that triggered it.
 */
export async function sendPortalEmail(message: PortalEmailMessage): Promise<boolean> {
  let env: ReturnType<typeof portalEnv>;
  try {
    env = portalEnv();
  } catch {
    console.error("[portal email] skipped: portal environment is incomplete");
    return false;
  }
  if (!env.resendKey) {
    // No subject here: it can carry a sender's name.
    console.warn("[portal email] skipped: PORTAL_RESEND_API_KEY is not set");
    return false;
  }

  try {
    const payload = {
      from: env.emailFrom,
      to: typeof message.to === "string" ? [message.to] : [...message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    };
    const emails = new Resend(env.resendKey).emails;
    const { error } = message.idempotencyKey
      ? await emails.send(payload, { idempotencyKey: message.idempotencyKey })
      : await emails.send(payload);
    if (error) {
      console.error("[portal email] Resend rejected the message", error.name);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[portal email] Resend unreachable", err instanceof Error ? err.name : "unknown");
    return false;
  }
}
