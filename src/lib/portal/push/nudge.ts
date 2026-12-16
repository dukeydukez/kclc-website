import "server-only";
import { after } from "next/server";
import { pushEnabled } from "../env";
import { logPortalFailure } from "../log";
import { drainPushOutbox } from "./drain";

/** A nudge's drain stays short: after() only lives as long as the request's own limit. */
export const NUDGE_BUDGET_MS = 8_000;

/**
 * After an action's write succeeds, drains the outbox once the response has
 * gone, so the alert goes out in seconds rather than at the next minute's
 * sweep. Only a speed-up: the sweep is what guarantees delivery. Never
 * throws and never changes the action's result; outside a request scope
 * after() throws, which is logged and otherwise ignored.
 */
export function nudgePushDrain(): void {
  if (!pushEnabled()) return;
  try {
    after(async () => {
      try {
        await drainPushOutbox({ budgetMs: NUDGE_BUDGET_MS });
      } catch (err) {
        logPortalFailure("push nudge", err);
      }
    });
  } catch (err) {
    logPortalFailure("push nudge", err);
  }
}
