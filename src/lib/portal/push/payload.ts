import type { Database } from "../database.types";

/** Every outbox category, the database enum (includes `test`). */
export type PushCategory = Database["public"]["Enums"]["push_category"];

/** The six categories a person can switch on or off (no `test`). */
export const PUSH_CATEGORIES = [
  "updates",
  "forum_replies",
  "event_decisions",
  "plan_reviews",
  "admin_signups",
  "birthdays",
] as const satisfies readonly PushCategory[];

export type PushUserCategory = (typeof PUSH_CATEGORIES)[number];

/** The variants the outbox accepts (its check constraint). */
export type PushVariant = "new" | "approved" | "declined" | "comment" | "final" | "reopened";

/**
 * Everything a payload is built from. The only string is `linkId`, and it is
 * checked to be a uuid, so no free text from the database can reach a lock screen.
 */
export type PayloadInput = {
  category: PushCategory;
  variant: PushVariant;
  linkId: string | null;
  itemCount: number | null;
  badge: number;
};

export type PushPayload = {
  v: 1;
  title: string;
  body: string;
  url: string;
  badge: number;
  tag: string;
};

/** A wording-table key. A misspelt category or variant fails the build, not a send. */
export type PayloadKey = `${PushCategory}:${PushVariant}`;

type Row = { title: string; body: string; path: (id: string) => string; needsLink: boolean };

const READ = "Open the app to read it.";
const DETAILS = "Open the app for the details.";

const TABLE: Partial<Record<PayloadKey, Row>> = {
  "updates:new": { title: "New update in KCLC Staff", body: READ, path: (id) => `/portal/updates#post-${id}`, needsLink: true },
  "forum_replies:new": { title: "New reply in a thread you’re in", body: READ, path: (id) => `/portal/forum/${id}`, needsLink: true },
  "event_decisions:approved": { title: "Your event was approved", body: DETAILS, path: (id) => `/portal/calendar/${id}`, needsLink: true },
  "event_decisions:declined": { title: "Your event needs a look", body: DETAILS, path: (id) => `/portal/calendar/${id}`, needsLink: true },
  "plan_reviews:comment": { title: "New comment on your ministry plan", body: READ, path: (id) => `/portal/plans/${id}`, needsLink: true },
  "plan_reviews:final": { title: "Your ministry plan was marked final", body: DETAILS, path: (id) => `/portal/plans/${id}`, needsLink: true },
  "plan_reviews:reopened": { title: "Your ministry plan was reopened", body: DETAILS, path: (id) => `/portal/plans/${id}`, needsLink: true },
  "admin_signups:new": { title: "A new staff sign-up is waiting", body: "Open the app to review it.", path: () => "/portal/admin/people", needsLink: false },
  "birthdays:new": { title: "A staff birthday today", body: "Open the app to send your wishes.", path: () => "/portal", needsLink: false },
  "test:new": { title: "Alerts are on", body: "This is the test you asked for.", path: () => "/portal/account#alerts", needsLink: false },
};

const FIXED_TAGS: ReadonlySet<PushCategory> = new Set(["birthdays", "test", "admin_signups"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Builds the lock-screen payload from the fixed wording table. Throws on an unknown combination (a programming error). */
export function buildPayload(input: PayloadInput): PushPayload {
  const key: PayloadKey = `${input.category}:${input.variant}`;
  const row = TABLE[key];
  if (!row) throw new Error(`No alert wording for ${input.category}/${input.variant}`);
  if (!Number.isInteger(input.badge) || input.badge < 0) throw new Error("Badge must be a non-negative integer");

  let linkId: string | null = null;
  if (row.needsLink) {
    if (input.linkId === null || !UUID.test(input.linkId)) throw new Error(`Alert ${input.category} needs a link id`);
    linkId = input.linkId;
  }

  let title = row.title;
  if (input.category === "birthdays") {
    const n = input.itemCount ?? 1;
    if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error("Birthday count out of range");
    title = n === 1 ? row.title : `${n} staff birthdays today`;
  }

  return {
    v: 1,
    title,
    body: row.body,
    url: row.path(linkId ?? ""),
    badge: input.badge,
    tag: FIXED_TAGS.has(input.category) || linkId === null ? input.category : `${input.category}:${linkId}`,
  };
}

export type DeliveryOptions = {
  TTL: number;
  urgency: "very-low" | "low" | "normal" | "high";
  topic?: string;
};

const DAY_SECONDS = 86400;
const TOPICS: Partial<Record<PushCategory, string>> = {
  updates: "updates",
  forum_replies: "forum",
  admin_signups: "signups",
  birthdays: "birthdays",
};

/** TTL, urgency and topic per category. */
export function deliveryOptions(category: PushCategory): DeliveryOptions {
  const topic = TOPICS[category];
  const base: DeliveryOptions =
    category === "birthdays"
      ? { TTL: 43200, urgency: "low" }
      : category === "test"
        ? { TTL: 600, urgency: "normal" }
        : { TTL: DAY_SECONDS, urgency: "normal" };
  return topic === undefined ? base : { ...base, topic };
}
