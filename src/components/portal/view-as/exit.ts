import { z } from "zod";
import { VIEW_AS_EXIT_ROUTE, safePortalNext } from "@/lib/portal/access";
import { announceViewChange } from "./broadcast";

export type ExitReason = "exit" | "switch" | "sign_out";

const answerSchema = z.object({ next: z.string() });

/**
 * Ends the view through the one write the proxy allows while viewing, tells the
 * other open tabs, and resolves to where the browser goes next (a portal path
 * only). Rejects when the view couldn't be ended.
 */
export async function postExit(reason: ExitReason): Promise<string> {
  const res = await fetch(VIEW_AS_EXIT_ROUTE, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) throw new Error(`view-as exit ${res.status}`);
  const answer = answerSchema.safeParse(await res.json());
  if (!answer.success) throw new Error("view-as exit answer");
  announceViewChange("ended");
  return safePortalNext(answer.data.next);
}
