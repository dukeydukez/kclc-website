"use server";

import { z } from "zod";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { SEEN_SECTIONS, type SeenSection } from "./sections";

type SeenResult = { ok: boolean };

const sectionSchema = z.enum(SEEN_SECTIONS);

// mark_seen errors on duplicate sections, so callers pass distinct ones.
async function record(sections: SeenSection[], where: string): Promise<SeenResult> {
  try {
    const supabase = await createPortalServerClient();
    const { error } = await supabase.schema("portal").rpc("mark_seen", { p_sections: sections });
    if (error) {
      logPortalFailure(where, error);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    logPortalFailure(where, err);
    return { ok: false };
  }
}

/** Stamps one section as seen for the signed-in person. Never throws. */
export async function markSeen(section: SeenSection): Promise<SeenResult> {
  const parsed = sectionSchema.safeParse(section);
  if (!parsed.success) return { ok: false };
  return record([parsed.data], "mark seen");
}

/** Stamps every section as seen. Never throws. */
export async function markAllSeen(): Promise<SeenResult> {
  return record([...SEEN_SECTIONS], "mark all seen");
}
