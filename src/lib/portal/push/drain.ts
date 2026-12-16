import "server-only";
import { pushEnabled, vapidServerConfig } from "../env";
import { logPortalFailure } from "../log";
import type { Database } from "../database.types";
import { createPortalAdminClient } from "../supabase/admin";
import { buildPayload, deliveryOptions, type PushPayload, type PushVariant } from "./payload";
import { quietUntil } from "./quiet-hours";
import { subscriptionInputSchema } from "./schema";
import { SEND_TOTAL_LIMIT_MS, sendToDevice, type DeviceTarget, type SendOutcome, type SendResult } from "./send";

/** One claimed outbox row, as portal.claim_push_batch returns it. */
type ClaimedRow = Database["portal"]["Functions"]["claim_push_batch"]["Returns"][number];

/** finish_push's device results (migration 20261224000200, preflight ruling F2). */
type DeviceResult = "delivered" | "gone" | "failed" | "device_failed" | "config";
/** release: claimed but never sent (time ran out); finish_push requeues it and refunds the attempt. */
type RowOutcome = "sent" | "retry" | "dead" | "release";
type FinishedDevice = { id: string; result: DeviceResult; status: number | null };
type FinishedRow = { id: string; outcome: RowOutcome; devices: FinishedDevice[] };

export type DrainCounts = {
  claimed: number;
  sent: number;
  retried: number;
  dead: number;
  /** Claimed, never sent, handed back with the attempt refunded. */
  released: number;
  skippedRows: number;
  skipped: "disabled" | "config" | null;
};

export type DrainDeps = {
  client: () => ReturnType<typeof createPortalAdminClient>;
  send: typeof sendToDevice;
  /** Milliseconds, for the budget only. */
  clock: () => number;
};

export type DrainOptions = { now?: Date; budgetMs?: number; deps?: Partial<DrainDeps> };

export const DRAIN_BATCH = 50;
export const MAX_IN_FLIGHT = 6;
/**
 * The cron route's budget. The drain stops starting rows after this; a send
 * already running can take up to 10 s more (send.ts), then finish_push runs,
 * so the route stays under its maxDuration of 30 s.
 */
export const CRON_DRAIN_BUDGET_MS = 15_000;

const DEFAULT_DEPS: DrainDeps = { client: createPortalAdminClient, send: sendToDevice, clock: () => Date.now() };
const ZERO: DrainCounts = { claimed: 0, sent: 0, retried: 0, dead: 0, released: 0, skippedRows: 0, skipped: null };

const DEVICE_RESULT: Record<SendResult, DeviceResult> = {
  delivered: "delivered",
  gone: "gone",
  retry: "failed",
  too_big: "failed",
  device_failed: "device_failed",
  config: "config",
};

/**
 * sent if any device took it; retry if any can try again and none took it, or
 * if every device sent to came back `config` (our VAPID setup, not the device:
 * fixable, so it backs off and goes dead at 5 attempts like any retry);
 * otherwise dead. A device refused by the host check was never sent to, so
 * it never counts towards that retry.
 */
function rowOutcome(done: readonly DeviceDone[]): RowOutcome {
  const results = done.map((o) => o.result);
  if (results.includes("delivered")) return "sent";
  if (results.includes("retry")) return "retry";
  const sent = done.filter((o) => o.sent);
  if (sent.length > 0 && sent.every((o) => o.result === "config")) return "retry";
  return "dead";
}

const NOT_STARTED = Symbol("not started");

/**
 * At most `size` tasks running at once, across every row. A task that gets a
 * slot only after `mayStart()` turns false is never started: it gives the slot
 * to the next in line and resolves to NOT_STARTED.
 */
function semaphore(size: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>, mayStart: () => boolean): Promise<T | typeof NOT_STARTED> {
    while (running >= size) await new Promise<void>((resolve) => waiting.push(resolve));
    if (!mayStart()) {
      waiting.shift()?.();
      return NOT_STARTED;
    }
    running += 1;
    try {
      return await task();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

type ParsedDevice = { ok: true; target: DeviceTarget } | { ok: false; id: string };

/**
 * The row's devices. Each is re-checked against the push-service host list
 * before anything is sent; one that fails is reported `config` and never sent to.
 */
function parseDevices(subscriptions: unknown): ParsedDevice[] {
  if (!Array.isArray(subscriptions)) return [];
  return subscriptions.flatMap((raw): ParsedDevice[] => {
    const s = (raw ?? {}) as Record<string, unknown>;
    const id = typeof s.id === "string" ? s.id : null;
    if (!id) return [];
    const parsed = subscriptionInputSchema.safeParse({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } });
    if (!parsed.success) return [{ ok: false, id }];
    const { endpoint, keys } = parsed.data;
    return [{ ok: true, target: { id, endpoint, p256dh: keys.p256dh, auth: keys.auth } }];
  });
}

function payloadFor(row: ClaimedRow): PushPayload | null {
  try {
    // buildPayload refuses any variant outside its table, so the cast can't let one through.
    return buildPayload({
      category: row.category,
      variant: row.variant as PushVariant,
      linkId: row.link_id,
      itemCount: row.item_count,
      badge: row.badge,
    });
  } catch (err) {
    logPortalFailure("push payload", err);
    return null;
  }
}

type Run = ReturnType<typeof semaphore>;
type DeviceDone = { id: string; sent: boolean } & SendOutcome;

/**
 * One row. Each device send checks the cutoff when it gets a slot, so no send
 * starts after it. Mapping when the cutoff stops some devices:
 * - none of the row's sends started: release (requeued, attempt refunded);
 * - some started: retry, reporting only the devices that ran, so every
 *   device gets the alert on the next attempt (a device that already took
 *   it may see it again; the same tag replaces it rather than stacking).
 */
async function sendRow(row: ClaimedRow, send: DrainDeps["send"], run: Run, mayStart: () => boolean): Promise<FinishedRow> {
  const payload = payloadFor(row);
  if (!payload) return { id: row.id, outcome: "dead", devices: [] };
  const options = deliveryOptions(row.category);
  const outcomes = await Promise.all(
    parseDevices(row.subscriptions).map(async (device): Promise<DeviceDone | typeof NOT_STARTED> => {
      if (!device.ok) return { id: device.id, sent: false, result: "config", status: null };
      const out = await run(() => send(device.target, payload, options), mayStart);
      return out === NOT_STARTED ? NOT_STARTED : { id: device.target.id, sent: true, ...out };
    }),
  );
  const done = outcomes.filter((o): o is DeviceDone => o !== NOT_STARTED);
  const unstarted = outcomes.length - done.length;
  if (unstarted > 0 && !done.some((o) => o.sent)) return { id: row.id, outcome: "release", devices: [] };
  return {
    id: row.id,
    outcome: unstarted > 0 ? "retry" : rowOutcome(done),
    devices: done.map((o) => ({ id: o.id, result: DEVICE_RESULT[o.result], status: o.status })),
  };
}

/**
 * Sends a claimed batch with at most six sends in flight. No send starts once
 * `canStart()` is false; rows with nothing sent go back as release, so none is
 * stranded in `sending` and none loses an attempt it never used.
 */
async function sendBatch(rows: readonly ClaimedRow[], send: DrainDeps["send"], canStart: () => boolean): Promise<FinishedRow[]> {
  const run = semaphore(MAX_IN_FLIGHT);
  const finished: FinishedRow[] = new Array(rows.length);
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const index = next++;
      const row = rows[index]!;
      finished[index] = canStart() ? await sendRow(row, send, run, canStart) : { id: row.id, outcome: "release", devices: [] };
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, rows.length) }, worker));
  return finished;
}

function tally(counts: DrainCounts, rows: readonly FinishedRow[]): DrainCounts {
  return {
    ...counts,
    claimed: counts.claimed + rows.length,
    sent: counts.sent + rows.filter((r) => r.outcome === "sent").length,
    retried: counts.retried + rows.filter((r) => r.outcome === "retry").length,
    dead: counts.dead + rows.filter((r) => r.outcome === "dead").length,
    released: counts.released + rows.filter((r) => r.outcome === "release").length,
  };
}

async function skipDue(client: DrainDeps["client"]): Promise<number> {
  const { data, error } = await client().schema("portal").rpc("skip_due_push");
  if (error) {
    logPortalFailure("push skip", error);
    return 0;
  }
  return data ?? 0;
}

/**
 * Drains the alert outbox (spec "Sending"). With the switch off, due rows are
 * skipped so nothing floods out later; with VAPID missing, nothing is touched.
 * Quiet hours are applied inside the claim. Never throws: every error is
 * logged and the counts so far come back.
 */
export async function drainPushOutbox(options: DrainOptions = {}): Promise<DrainCounts> {
  const { now = new Date(), budgetMs = 20_000 } = options;
  const deps: DrainDeps = { ...DEFAULT_DEPS, ...options.deps };
  let counts = ZERO;
  try {
    if (!pushEnabled()) return { ...ZERO, skipped: "disabled", skippedRows: await skipDue(deps.client) };
    if (!vapidServerConfig()) {
      logPortalFailure("push config", { code: "vapid_missing" });
      return { ...ZERO, skipped: "config" };
    }

    const portal = deps.client().schema("portal");
    const start = deps.clock();
    const elapsed = () => deps.clock() - start;
    const withinBudget = () => elapsed() < budgetMs;
    // A new batch only when a send started now could finish inside the budget
    // (the first batch always goes: the budget is the caller's choice, and the
    // per-send cutoff keeps any tail within SEND_TOTAL_LIMIT_MS).
    const mayClaim = (first: boolean) => withinBudget() && (first || budgetMs - elapsed() > SEND_TOTAL_LIMIT_MS);
    let configLogged = false;
    let first = true;

    while (mayClaim(first)) {
      first = false;
      const quiet = quietUntil(new Date(now.getTime() + elapsed()));
      const claim = await portal.rpc("claim_push_batch", { p_limit: DRAIN_BATCH, p_quiet_until: quiet?.toISOString() ?? null });
      if (claim.error) {
        logPortalFailure("push claim", claim.error);
        break;
      }
      const rows = claim.data ?? [];
      if (rows.length === 0) break;

      const finished = await sendBatch(rows, deps.send, withinBudget);
      counts = tally(counts, finished);
      const config = finished.flatMap((r) => r.devices).find((d) => d.result === "config");
      if (config && !configLogged) {
        configLogged = true;
        logPortalFailure("push config", { code: String(config.status ?? "none") });
      }

      const done = await portal.rpc("finish_push", { p_results: finished });
      if (done.error) {
        logPortalFailure("push finish", done.error);
        break;
      }
      if (rows.length < DRAIN_BATCH) break;
    }
  } catch (err) {
    logPortalFailure("push drain", err);
  }
  return counts;
}
