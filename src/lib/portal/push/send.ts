import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { vapidServerConfig, type VapidServerConfig } from "../env";
import { logPortalFailure } from "../log";
import type { DeliveryOptions, PushPayload } from "./payload";

export type DeviceTarget = { id: string; endpoint: string; p256dh: string; auth: string };

export type SendResult = "delivered" | "gone" | "retry" | "device_failed" | "config" | "too_big";

export type SendOutcome = { result: SendResult; status: number | null };

export type SendDeps = {
  sendNotification: (
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: DeliveryOptions & { timeout: number },
  ) => Promise<{ statusCode: number }>;
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  vapidConfig: () => VapidServerConfig | null;
};

/** web-push's own timeout is a socket idle timeout; this is the whole send's limit. */
export const SEND_TOTAL_LIMIT_MS = 10_000;

const FCM_HOST = "fcm.googleapis.com";
const DEFAULT_DEPS: SendDeps = { sendNotification, setVapidDetails, vapidConfig: vapidServerConfig };

// setVapidDetails is global state in web-push: set it once per process (per
// setter, so each test's fake starts fresh).
const configured = new WeakSet<SendDeps["setVapidDetails"]>();

function hostOf(endpoint: string): string | null {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return null;
  }
}

/** The push service's answer, as the spec's table maps it. A null status is a network fault or timeout. */
export function mapSendStatus(status: number | null, endpoint: string): SendResult {
  if (status === null) return "retry";
  if (status >= 200 && status < 300) return "delivered";
  if (status === 404 || status === 410) return "gone";
  if (status === 413) return "too_big";
  if (status === 429 || status >= 500) return "retry";
  // FCM answers 403 when the subscription was made with another key: the device's fault.
  if (status === 403 && hostOf(endpoint) === FCM_HOST) return "device_failed";
  // 400, any other 403 (Apple's BadJwtToken), 401 and the rest: our setup, never the device's.
  if (status >= 400) return "config";
  return "retry";
}

/** The status on a web-push rejection (a WebPushError), or null. Never reads anything else from it. */
function statusOf(err: unknown): number | null {
  if (err && typeof err === "object" && "statusCode" in err) {
    const code = (err as { statusCode: unknown }).statusCode;
    return typeof code === "number" ? code : null;
  }
  return null;
}

const TIMED_OUT = Symbol("timed out");

/** Resolves to the push service's status, or null on a network fault or when the total limit passes first. */
async function statusWithin(send: Promise<{ statusCode: number }>): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), SEND_TOTAL_LIMIT_MS);
  });
  try {
    const settled = await Promise.race([send.then((r) => r.statusCode), limit]);
    return settled === TIMED_OUT ? null : settled;
  } catch (err) {
    return statusOf(err);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends one payload to one device and maps the answer. Never throws. Logs only
 * the status and the endpoint's host: the endpoint itself is a bearer
 * capability, and a WebPushError carries it, so the error is never logged.
 */
export async function sendToDevice(
  target: DeviceTarget,
  payload: PushPayload,
  options: DeliveryOptions,
  deps: SendDeps = DEFAULT_DEPS,
): Promise<SendOutcome> {
  const config = deps.vapidConfig();
  if (!config) return { result: "config", status: null };
  try {
    if (!configured.has(deps.setVapidDetails)) {
      deps.setVapidDetails(config.subject, config.publicKey, config.privateKey);
      configured.add(deps.setVapidDetails);
    }
  } catch (err) {
    logPortalFailure("push vapid setup", { code: err instanceof Error ? err.name : "unknown" });
    return { result: "config", status: null };
  }

  // Through a promise, so a synchronous throw is a rejection like any other.
  const pending = Promise.resolve().then(() =>
    deps.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(payload),
      { ...options, timeout: SEND_TOTAL_LIMIT_MS },
    ),
  );
  // A rejection after the timer wins must not surface as unhandled.
  pending.catch(() => {});
  const status = await statusWithin(pending);
  const result = mapSendStatus(status, target.endpoint);
  if (result !== "delivered") {
    logPortalFailure(`push send (${hostOf(target.endpoint) ?? "bad host"})`, { code: String(status ?? "no_status") });
  }
  return { result, status };
}
