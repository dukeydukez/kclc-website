import "server-only";
import { sendPortalEmail } from "../email/send";
import type { ChurchRole } from "../database.aliases";
import { contactEmail } from "../email/templates";
import { portalEnv } from "../env";
import { createPortalAdminClient } from "../supabase/admin";

// The only service-role read in the directory. Runs only after
// portal.record_contact() returned true as the signed-in sender, and reads
// exactly two rows by id with four explicit columns. Addresses go to Resend
// and never back to the caller.

export type RelayOutcome = "sent" | "failed";

type Person = { id: string; full_name: string | null; email: string | null; church_role: ChurchRole };

const log = (where: string, detail: unknown) => console.error(`[portal directory] contact ${where}`, detail);

export async function relayContact(input: { senderId: string; recipientId: string; message: string }): Promise<RelayOutcome> {
  try {
    const env = portalEnv();
    const { data, error } = await createPortalAdminClient()
      .from("profiles")
      .select("id, full_name, email, church_role")
      .in("id", [input.senderId, input.recipientId]);
    if (error) {
      log("address read failed", (error as { code?: string }).code ?? "unknown");
      return "failed";
    }
    const rows = (data ?? []) as Person[];
    const sender = rows.find((r) => r.id === input.senderId);
    const recipient = rows.find((r) => r.id === input.recipientId);
    const replyTo = sender?.email?.trim();
    const to = recipient?.email?.trim();
    if (!sender || !replyTo || !to) {
      log("skipped", "an address is missing");
      return "failed";
    }
    const email = contactEmail(
      { senderName: sender.full_name ?? "", senderRole: sender.church_role, message: input.message },
      env.siteUrl,
    );
    const sent = await sendPortalEmail({ ...email, to, replyTo });
    if (!sent) log("send failed", { recipientId: input.recipientId });
    return sent ? "sent" : "failed";
  } catch (err) {
    log("failed", err instanceof Error ? err.name : "unknown");
    return "failed";
  }
}
