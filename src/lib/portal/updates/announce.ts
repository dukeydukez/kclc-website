import "server-only";
import { sendPortalBatch } from "../email/batch";
import { announcementEmail } from "../email/templates";
import { portalEnv } from "../env";
import { createPortalAdminClient } from "../supabase/admin";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { renderPostMarkdown } from "./markdown";

// The only service-role read in updates: the recipient list for a church-wide
// update. profiles.email is column-revoked from `authenticated`, so it can't be
// read as the poster. Called only after the poster's own RLS insert succeeded.

export type AnnouncedPost = { id: string; title: string; body: string; authorName: string | null };
export type AnnounceOutcome = { kind: "sent"; sent: number; failed: number } | { kind: "none" } | { kind: "failed" };

/** Generous for a staff portal; logged if reached. */
const RECIPIENT_LIMIT = 5000;

const log = (where: string, detail: unknown) => console.error(`[portal updates] announcement ${where}`, detail);

async function recipients(): Promise<string[] | null> {
  const { data, error } = await createPortalAdminClient()
    .from("profiles")
    .select("email")
    .eq("status", "approved")
    .eq("email_announcements", true)
    .eq("email_confirmed", true)
    .limit(RECIPIENT_LIMIT);
  if (error) {
    log("recipient read failed", (error as { code?: string }).code ?? "unknown");
    return null;
  }
  const rows = (data ?? []) as { email: string | null }[];
  if (rows.length >= RECIPIENT_LIMIT) console.warn("[portal updates] announcement recipient limit reached");
  const seen = new Set<string>();
  return rows
    .map((r) => (r.email ?? "").trim())
    .filter((email) => {
      const key = email.toLowerCase();
      if (!email || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/**
 * Emails a church-wide update to every approved person with announcement
 * emails on, one email each, in batches of 50. Never throws.
 */
export async function announceChurchWide(post: AnnouncedPost): Promise<AnnounceOutcome> {
  try {
    // Nobody is emailed on behalf of a viewed person. The post insert is refused first; this is the backstop.
    if (readOnlyRefusal(await getPortalViewer())) return { kind: "failed" };
    const env = portalEnv();
    if (!env.secretKey) {
      log("skipped", "SUPABASE_SECRET_KEY is not set");
      return { kind: "failed" };
    }
    const to = await recipients();
    if (to === null) return { kind: "failed" };
    if (to.length === 0) return { kind: "none" };

    const email = announcementEmail(
      { postId: post.id, title: post.title, bodyHtml: renderPostMarkdown(post.body), bodyText: post.body, authorName: post.authorName },
      env.siteUrl,
    );
    const outcome = await sendPortalBatch(
      to.map((address) => ({ ...email, to: address })),
      `portal-announcement/${post.id}`,
    );
    if (outcome.failed > 0) log("partly failed", { postId: post.id, sent: outcome.sent, failed: outcome.failed });
    return outcome.sent === 0 ? { kind: "failed" } : { kind: "sent", ...outcome };
  } catch (err) {
    log("failed", err instanceof Error ? err.name : "unknown");
    return { kind: "failed" };
  }
}

/** What the poster sees once a church-wide update is in. */
export function announcementMessage(outcome: AnnounceOutcome): string {
  if (outcome.kind === "none") return "Posted. Nobody has announcement emails turned on.";
  // Failures are logged server-side (console.error) for an admin to find; nobody is emailed.
  if (outcome.kind === "failed") return "Posted. The email didn’t go out. We’ve logged it for an admin.";
  const people = outcome.sent === 1 ? "1 person" : `${outcome.sent} people`;
  const partial = outcome.failed > 0 ? " Some emails didn’t go out. We’ve logged it for an admin." : "";
  return `Posted. Email sent to ${people}.${partial}`;
}
