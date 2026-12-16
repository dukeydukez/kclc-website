// web-push 4.0.0 is ESM (named exports from src/index.js) and ships no types.
// Only what the portal uses is declared, copied from its README and
// src/web-push-error.js. Everything else stays untyped on purpose.
declare module "web-push" {
  export type PushSubscription = {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };

  export type RequestOptions = {
    /** Socket idle timeout in ms, not a total deadline (README "Options"). */
    timeout?: number;
    TTL?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    topic?: string;
    headers?: Record<string, string>;
    contentEncoding?: "aes128gcm" | "aesgcm";
  };

  export type SendResult = {
    statusCode: number;
    body: string;
    headers: Record<string, string | string[] | undefined>;
  };

  export function setVapidDetails(subject: string, publicKey: string, privateKey: string): void;

  export function sendNotification(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: RequestOptions,
  ): Promise<SendResult>;

  /** Carries the push endpoint: never log or serialize one. */
  export class WebPushError extends Error {
    constructor(
      message: string,
      statusCode: number,
      headers: Record<string, string | string[] | undefined>,
      body: string,
      endpoint: string,
    );
    readonly statusCode: number;
    readonly headers: Record<string, string | string[] | undefined>;
    readonly body: string;
    readonly endpoint: string;
  }
}
