import { z } from "zod";
import { PUSH_CATEGORIES } from "./payload";

/** The four push-service host patterns. `*` stands for one DNS label. Mirrors the SQL check in 20261224000100. */
export const PUSH_ENDPOINT_HOSTS = [
  "fcm.googleapis.com",
  "*.push.apple.com",
  "updates.push.services.mozilla.com",
  "*.notify.windows.com",
] as const;

export const PUSH_ENDPOINT_MAX_LENGTH = 1000;

// Same expression as push_subscriptions_endpoint_host: lowercase https, an
// allowed host, then a slash. A port, userinfo or look-alike suffix cannot match.
const ENDPOINT_PATTERN =
  /^https:\/\/(fcm\.googleapis\.com|[a-z0-9-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

// Tighter than SQL: no whitespace or control characters, and it must parse.
const SAFE_CHARS = /^[\x21-\x7e]+$/;

function parsesCleanly(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "";
  } catch {
    return false;
  }
}

export const pushEndpointSchema = z
  .string()
  .max(PUSH_ENDPOINT_MAX_LENGTH)
  .regex(ENDPOINT_PATTERN)
  .regex(SAFE_CHARS)
  .refine(parsesCleanly);

const P256DH = /^[A-Za-z0-9_-]{80,100}$/;
const AUTH = /^[A-Za-z0-9_-]{16,32}$/;

export const subscriptionInputSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    p256dh: z.string().regex(P256DH),
    auth: z.string().regex(AUTH),
  }),
});

export const prefInputSchema = z.object({
  category: z.enum(PUSH_CATEGORIES),
  on: z.boolean(),
});

export const deviceIdSchema = z.object({ id: z.uuid() });

export type SubscriptionInput = z.infer<typeof subscriptionInputSchema>;
