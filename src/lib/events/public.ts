import "server-only";
import { PortalEnvError, portalEnv } from "@/lib/portal/env";
import { logPortalFailure, logPortalNotice } from "@/lib/portal/log";
import { createPortalAdminClient } from "@/lib/portal/supabase/admin";
import { previewEventRows } from "./fixtures";
import { type PublicOccurrence, parsePublicCalendarRows, publicOccurrences, publicWindow } from "./view";

/** How far ahead the public calendar looks, from Toronto midnight today. */
export const PUBLIC_EVENTS_DAYS = 90;

/** Dev-only filled state for screenshots: `next dev` with PORTAL_PREVIEW_FIXTURES=1. Never in a production build. */
export function previewFixturesEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.PORTAL_PREVIEW_FIXTURES === "1";
}

/** True when the service-role client can be built; logs a code and returns false when the env is missing. */
function portalConfigured(): boolean {
  try {
    if (portalEnv().secretKey) return true;
    logPortalNotice("public events: SUPABASE_SECRET_KEY missing, showing the empty state");
  } catch (err) {
    if (!(err instanceof PortalEnvError)) throw err;
    logPortalNotice("public events: PortalEnvError, showing the empty state");
  }
  return false;
}

/**
 * Confirmed public events from Toronto midnight today to PUBLIC_EVENTS_DAYS
 * ahead, through portal.public_calendar (service role, ten public columns,
 * no cookies or headers, so /events stays static).
 *
 * Missing env returns [] so the build always passes. A query error throws, so
 * ISR keeps serving the last good page instead of caching an empty one.
 */
export async function loadPublicEvents(now: Date = new Date()): Promise<PublicOccurrence[]> {
  const { from, to } = publicWindow(now, PUBLIC_EVENTS_DAYS);
  if (previewFixturesEnabled()) return publicOccurrences(previewEventRows(now), from, to);
  if (!portalConfigured()) return [];

  const { data, error } = await createPortalAdminClient()
    .schema("portal")
    .rpc("public_calendar", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) {
    logPortalFailure("public events", error);
    throw new Error("public_calendar failed");
  }
  return publicOccurrences(parsePublicCalendarRows(data), from, to);
}
