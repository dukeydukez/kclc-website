"use server";

import { z } from "zod";
import { pushEnabled } from "../env";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { loadBadgeCount } from "./load";
import { SEEN_SECTIONS, type SeenSection } from "./sections";

/** `badge` is the app-icon count after the stamp, or null when alerts are off or it couldn't be read. */
type SeenResult = { ok: boolean; badge: number | null };

const sectionSchema = z.enum(SEEN_SECTIONS);

// mark_seen errors on duplicate sections, so callers pass distinct ones.
async function record(sections: SeenSection[], where: string): Promise<SeenResult> {
  try {
    const supabase = await createPortalServerClient();
    const { error } = await supabase.schema("portal").rpc("mark_seen", { p_sections: sections });
    if (error) {
      logPortalFailure(where, error);
      return { ok: false, badge: null };
    }
  } catch (err) {
    logPortalFailure(where, err);
    return { ok: false, badge: null };
  }
  // Only with alerts on: otherwise no extra query runs. loadBadgeCount never throws.
  return { ok: true, badge: pushEnabled() ? await loadBadgeCount() : null };
}

/** Stamps one section as seen for the signed-in person. Never throws. */
export async function markSeen(section: SeenSection): Promise<SeenResult> {
  const parsed = sectionSchema.safeParse(section);
  if (!parsed.success) return { ok: false, badge: null };
  return record([parsed.data], "mark seen");
}

/** Stamps every section as seen. Never throws. */
export async function markAllSeen(): Promise<SeenResult> {
  return record([...SEEN_SECTIONS], "mark all seen");
}
